import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { WhatsAppHandler } from './whatsappHandler.js';
import * as core from './core.js';

// stdout carries the MCP protocol, so all logging (including the QR code) goes to stderr.
console.log = console.info = console.debug = (...args) => console.error(...args);

// LocalAuth stores the WhatsApp session relative to the current folder.
process.chdir(path.dirname(fileURLToPath(import.meta.url)));

const statePath = path.join(core.workspaceRoot, 'mcp-state.json');
const loadState = () => (fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {});
const saveState = (state) => fs.writeFileSync(statePath, `${JSON.stringify(state, null, 4)}\n`, 'utf8');

let handler = null;
let ready = null;

async function getWhatsApp() {
    if (!ready) {
        handler = new WhatsAppHandler();
        ready = handler.initialize()
            .then(() => handler.delay(5000))
            .then(() => handler);
        ready.catch(() => { ready = null; });
    }

    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(
            'WhatsApp is still connecting. If the Chromium window shows a QR code, scan it, then try again.'
        )), 45000);
    });

    try {
        return await Promise.race([ready, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

// Run WhatsApp operations one at a time: they share one browser page and the JSON files.
let queue = Promise.resolve();
function tool(fn) {
    return (args) => {
        const run = queue.then(async () => {
            try {
                const result = await fn(args);
                return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
            } catch (error) {
                return { isError: true, content: [{ type: 'text', text: error.message || String(error) }] };
            }
        });
        queue = run;
        return run;
    };
}

function buildDraft(type, profile, season) {
    const profileKey = profile;

    if (type === 'convocados') {
        const { profileConfig } = core.loadProfileConfig(profileKey);
        const file = profileConfig.convocados?.messageFile;
        if (!file || !profileConfig.group) {
            throw new Error(`config.json is missing "group" or "convocados.messageFile" under "${profile}".`);
        }
        const message = core.readRequiredTextFile(path.join(core.workspaceRoot, file), 'Message file');
        return { type, profile, group: profileConfig.group, message };
    }

    const ctx = core.getAutomatedConvocatoriaContext({ profileKey, seasonName: season });
    return {
        type,
        profile,
        group: ctx.groupName,
        season: ctx.season.season,
        playDate: core.formatDateForMessage(ctx.playDate),
        message: ctx.message,
        rules: ctx.season.INCLUDE_RULES ? core.getRulesContent() : null,
        poll: { question: ctx.pollQuestion, options: ctx.pollOptions, autoVote: ctx.pollAnswer },
    };
}

const draftId = (draft) => createHash('sha256').update(JSON.stringify(draft)).digest('hex').slice(0, 12);
const sentKey = (draft) => `${draft.profile}:${draft.type}:${core.getNextThursday().toDateString()}`;

const profile = z.enum(['TEST', 'FFCH']).default('TEST')
    .describe('TEST is the test group. FFCH is the real group.');
const season = z.string().optional().describe('Season name. Omit to pick it by date.');
const type = z.enum(['convocatoria', 'convocados']).default('convocatoria');

const server = new McpServer({ name: 'ffch-whatsapp', version: '1.0.0' });

server.registerTool('preview_message', {
    description: 'Show exactly what would be sent, without sending. Returns the previewId that send_message requires. Show the preview to the user.',
    inputSchema: { type, profile, season },
    annotations: { readOnlyHint: true },
}, tool(async (args) => {
    const draft = buildDraft(args.type, args.profile, args.season);
    return {
        previewId: draftId(draft),
        alreadySentForThisGame: Boolean(loadState()[sentKey(draft)]),
        ...draft,
    };
}));

server.registerTool('send_message', {
    description: 'Send a previewed message to the WhatsApp group. convocatoria also sends the rules if enabled, creates and votes on the attendance poll, and advances WEEK_NUMBER. Only call after the user approves the preview.',
    inputSchema: {
        type,
        profile,
        season,
        previewId: z.string().describe('From preview_message'),
        resend: z.boolean().default(false).describe('Send again although already sent for this game'),
    },
    annotations: { destructiveHint: true },
}, tool(async (args) => {
    const draft = buildDraft(args.type, args.profile, args.season);
    if (draftId(draft) !== args.previewId) {
        throw new Error('The content differs from the preview. Run preview_message again.');
    }
    const key = sentKey(draft);
    if (loadState()[key] && !args.resend) {
        throw new Error('Already sent for this game. Set resend to true only if the user asks for a second send.');
    }

    const whatsapp = await getWhatsApp();
    // Recorded before sending, so a partial failure cannot lead to a silent duplicate.
    saveState({ ...loadState(), [key]: { sentAt: new Date().toISOString(), pollQuestion: draft.poll?.question } });

    const run = args.type === 'convocados'
        ? core.runAutomatedConvocadosFlow
        : core.runAutomatedConvocatoriaFlow;
    await run(whatsapp, { profileKey: args.profile, seasonName: args.season });

    return { sent: true, group: draft.group };
}));

server.registerTool('get_attendance', {
    description: 'List who voted yes on the attendance poll for the next game.',
    inputSchema: {
        profile,
        pollQuestion: z.string().optional().describe('Exact poll question, if the poll was not sent through this server'),
        saveNewPlayers: z.boolean().default(false).describe('Add unknown voters to puntuacion.json'),
    },
}, tool(async (args) => {
    const ctx = core.getAutomatedConvocatoriaContext({ profileKey: args.profile });
    const sent = loadState()[`${args.profile}:convocatoria:${core.getNextThursday().toDateString()}`];
    const question = args.pollQuestion || sent?.pollQuestion || ctx.pollQuestion;
    const whatsapp = await getWhatsApp();

    if (args.saveNewPlayers) {
        await core.runAutomatedPollVotesFlow(whatsapp, { profileKey: args.profile, pollQuestion: question });
    }

    const voters = await whatsapp.getPollOptionVoters(ctx.groupName, question, ctx.pollAnswer[0]);
    return { question, count: voters.length, voters: voters.map((voter) => voter.name) };
}));

server.registerTool('list_group_members', {
    description: 'List the names of the members of the configured group.',
    inputSchema: { profile },
    annotations: { readOnlyHint: true },
}, tool(async (args) => {
    const { profileConfig } = core.loadProfileConfig(args.profile);
    const whatsapp = await getWhatsApp();
    const members = await whatsapp.getGroupParticipants(profileConfig.group);
    return members.map(({ name, isAdmin }) => ({ name, isAdmin }));
}));

server.registerTool('disconnect_whatsapp', {
    description: 'Close the WhatsApp browser session, for example before running the command line app.',
}, tool(async () => {
    if (handler) await handler.destroy();
    handler = null;
    ready = null;
    return { disconnected: true };
}));

async function shutdown() {
    if (handler) await handler.destroy();
    process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('end', shutdown);

await server.connect(new StdioServerTransport());
