import * as readline from 'readline';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { WhatsAppHandler } from './whatsappHandler.js';
import { FileHandler } from './fileHandler.js';
import { DateHandler } from './dateHandler.js';
import {
    parseOptions,
    formatErrorDetails,
    runAutomatedConvocadosFlow,
    runAutomatedConvocatoriaFlow,
    runAutomatedPollVotesFlow,
    runAutomatedGroupMembersFlow,
    printGroupMembers,
} from './core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const cliHelpPath = path.join(__dirname, 'CLI_HELP.md');
const defaultProfileKey = 'FFCH';
const testProfileKey = 'TEST';

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});

function prompt(question) {
    return new Promise((resolve) => rl.question(question, resolve));
}

function renderMarkdownForConsole(markdown) {
    const lines = markdown.split(/\r?\n/);
    const rendered = [];
    let inCodeBlock = false;

    for (const line of lines) {
        const trimmed = line.trim();

        if (trimmed.startsWith('```')) {
            inCodeBlock = !inCodeBlock;
            if (!inCodeBlock) {
                rendered.push('');
            }
            continue;
        }

        if (inCodeBlock) {
            rendered.push(line);
            continue;
        }

        if (trimmed.startsWith('#')) {
            rendered.push(trimmed.replace(/^#+\s*/, ''));
            rendered.push('');
            continue;
        }

        rendered.push(line.replace(/`([^`]+)`/g, '$1'));
    }

    return rendered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function loadCliHelp() {
    if (!fs.existsSync(cliHelpPath)) {
        return 'Help file not found.';
    }

    return renderMarkdownForConsole(fs.readFileSync(cliHelpPath, 'utf8'));
}

function parseCliArgs(argv) {
    const args = {
        auto: false,
        help: false,
        test: false,
        type: 'convocatoria',
        seasonName: null,
        pollQuestion: null,
    };

    for (let i = 2; i < argv.length; i += 1) {
        const arg = argv[i];

        if (arg === '--help' || arg === '-h') {
            args.help = true;
        } else if (arg === '--auto') {
            args.auto = true;
        } else if (arg === '--test') {
            args.test = true;
        } else if (arg === '--type' && i + 1 < argv.length) {
            args.type = argv[i + 1];
            i += 1;
        } else if (arg === '--season' && i + 1 < argv.length) {
            args.seasonName = argv[i + 1];
            i += 1;
        } else if (arg === '--poll-question' && i + 1 < argv.length) {
            args.pollQuestion = argv[i + 1];
            i += 1;
        }
    }

    return args;
}

async function sendMessageFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const useTemplate = await prompt('Use message template file? (y/n): ');

    let message;
    if (useTemplate.toLowerCase() === 'y') {
        const flHdl = new FileHandler();
        const dtHdl = new DateHandler();

        const weekDateIndex = 4;
        const initialSeasonDate = new Date(2023, 11, 14);
        const horaDeJuego = '8:00pm';
        const today = new Date(new Date().setHours(0, 0, 0, 0));

        let inicioTemporadaAA = initialSeasonDate.getFullYear();
        let diaDeJuego = dtHdl.getExpectedDate(today, weekDateIndex);
        let semanaTemporada = dtHdl.weekDifference(initialSeasonDate, diaDeJuego, weekDateIndex);
        let finTemporadaAA = diaDeJuego.getFullYear();

        let varObject = {
            groupName: groupName,
            diaDeJuego: diaDeJuego.toDateString(),
            horaDeJuego: horaDeJuego,
            inicioTemporadaAA: inicioTemporadaAA.toString(),
            finTemporadaAA: finTemporadaAA.toString(),
            semanaTemporada: semanaTemporada.toString(),
        };

        const templateFile = await prompt('Enter template file path (default: ../message.txt): ');
        let rawMessage = flHdl.readFileToText(templateFile.trim() || '../message.txt');
        message = flHdl.replaceVar(rawMessage, varObject);
    } else {
        message = await prompt('Enter message: ');
    }

    console.log(`\nMessage to send:\n${message}\n`);
    await wsaHdl.sendMessage(groupName, message);
}

async function sendPictureFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const filePath = await prompt('Enter image file path: ');
    const caption = await prompt('Enter caption (or press Enter to skip): ');

    const flHdl = new FileHandler();
    const resolvedPath = flHdl.resolvePath(filePath);

    if (!flHdl.fileExists(resolvedPath)) {
        console.error(`File not found: ${resolvedPath}`);
        return;
    }

    await wsaHdl.sendPicture(groupName, resolvedPath, caption);
}

async function createPollFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const pollName = await prompt('Enter poll question: ');
    const optionsRaw = await prompt('Enter poll options (comma-separated): ');
    const allowMultiple = await prompt('Allow multiple answers? (y/n): ');

    const pollOptions = parseOptions(optionsRaw);

    if (pollOptions.length < 2) {
        console.error('A poll needs at least 2 options.');
        return;
    }

    await wsaHdl.createPoll(groupName, pollName, pollOptions, {
        allowMultipleAnswers: allowMultiple.toLowerCase() === 'y',
    });
}

async function voteOnPollFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const pollName = await prompt('Enter poll question to vote on: ');
    const selectedRaw = await prompt('Enter your vote(s) (comma-separated option text): ');

    const selectedOptions = parseOptions(selectedRaw);

    if (selectedOptions.length === 0) {
        console.error('You must select at least one option.');
        return;
    }

    await wsaHdl.voteOnPoll(groupName, pollName, selectedOptions);
}

async function getPollVotersFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const pollName = await prompt('Enter poll question: ');
    const optionText = await prompt('Enter option to get voters for: ');

    const voters = await wsaHdl.getPollOptionVoters(groupName, pollName, optionText);

    if (voters.length === 0) {
        console.log('No voters found for that option.');
        return;
    }

    console.log(`\nVoters for "${optionText}":`);
    for (const voter of voters) {
        console.log(`- ${voter.name} (${voter.number})`);
    }
}

async function getGroupMembersFlow(wsaHdl) {
    const groupName = await prompt('Enter group name: ');
    const members = await wsaHdl.getGroupParticipants(groupName);
    printGroupMembers(groupName, members);
}

function showMenu() {
    console.log('\n========================================');
    console.log('  WhatsApp Group Chat - Web.js App');
    console.log('========================================');
    console.log('  1. Send a message');
    console.log('  2. Send a picture');
    console.log('  3. Create a poll');
    console.log('  4. Vote on a poll');
    console.log('  5. Get poll voters');
    console.log('  6. Get group members');
    console.log('  7. Exit');
    console.log('========================================\n');
}

async function main() {
    const args = parseCliArgs(process.argv);
    const profileKey = args.test ? testProfileKey : defaultProfileKey;

    if (args.help) {
        console.log(loadCliHelp());
        rl.close();
        return;
    }

    const wsaHdl = new WhatsAppHandler();

    console.log('Initializing WhatsApp client...');
    await wsaHdl.initialize();
    await new Promise((resolve) => setTimeout(resolve, 5000));

    if (args.auto) {
        try {
            if (args.type === 'convocados') {
                await runAutomatedConvocadosFlow(wsaHdl, {
                    profileKey,
                });
            } else if (args.type === 'convocatoria') {
                await runAutomatedConvocatoriaFlow(wsaHdl, {
                    profileKey,
                    seasonName: args.seasonName,
                });
            } else if (args.type === 'poll-votes') {
                await runAutomatedPollVotesFlow(wsaHdl, {
                    profileKey,
                    seasonName: args.seasonName,
                    pollQuestion: args.pollQuestion,
                });
            } else if (args.type === 'group-members') {
                await runAutomatedGroupMembersFlow(wsaHdl, {
                    profileKey,
                });
            } else {
                throw new Error(`Unknown type: ${args.type}. Supported types: convocados, convocatoria, poll-votes, group-members`);
            }
        } catch (error) {
            console.error(`\nError: ${formatErrorDetails(error)}`);
        } finally {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            await wsaHdl.destroy();
            rl.close();
        }

        return;
    }

    let running = true;
    while (running) {
        showMenu();
        const choice = await prompt('Select an option (1-7): ');

        try {
            switch (choice.trim()) {
                case '1':
                    await sendMessageFlow(wsaHdl);
                    break;
                case '2':
                    await sendPictureFlow(wsaHdl);
                    break;
                case '3':
                    await createPollFlow(wsaHdl);
                    break;
                case '4':
                    await voteOnPollFlow(wsaHdl);
                    break;
                case '5':
                    await getPollVotersFlow(wsaHdl);
                    break;
                case '6':
                    await getGroupMembersFlow(wsaHdl);
                    break;
                case '7':
                    running = false;
                    break;
                default:
                    console.log('Invalid option. Please select 1-7.');
            }
        } catch (error) {
            console.error(`Error: ${formatErrorDetails(error)}`);
        }
    }

    await wsaHdl.destroy();
    rl.close();
    console.log('Goodbye!');
}

main();
