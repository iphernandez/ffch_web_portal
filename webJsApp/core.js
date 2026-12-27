import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const workspaceRoot = path.resolve(__dirname, '..');
const scoreFilePath = path.join(workspaceRoot, 'puntuacion.json');
const defaultProfileKey = 'FFCH';
const defaultPuntaje = 3;

export function readRequiredTextFile(filePath, label) {
    if (!fs.existsSync(filePath)) {
        throw new Error(`${label} not found: ${filePath}`);
    }

    return fs.readFileSync(filePath, 'utf8');
}

export function loadProfileConfig(profileKey = defaultProfileKey) {
    const configPath = path.join(workspaceRoot, 'config.json');

    const rootConfig = JSON.parse(readRequiredTextFile(configPath, 'Config file'));
    const profileConfig = rootConfig[profileKey];

    if (!profileConfig) {
        throw new Error(
            `Config profile "${profileKey}" was not found in config.json. Available profiles: ${Object.keys(rootConfig).join(', ')}`
        );
    }

    return {
        configPath,
        rootConfig,
        profileConfig,
        profileKey,
    };
}

export function getNextThursday(baseDate = new Date()) {
    const date = new Date(baseDate);
    date.setHours(0, 0, 0, 0);

    const thursdayIndex = 4;
    const currentDay = date.getDay();
    const daysUntilThursday = (thursdayIndex - currentDay + 7) % 7;

    date.setDate(date.getDate() + daysUntilThursday);
    return date;
}

export function formatDateForMessage(date) {
    return date.toLocaleDateString('es-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

export function renderTemplate(template, variables) {
    return template.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (match, key) => {
        if (Object.prototype.hasOwnProperty.call(variables, key)) {
            return String(variables[key]);
        }
        return match;
    });
}

export function parseOptions(optionsRaw) {
    if (Array.isArray(optionsRaw)) {
        return optionsRaw.map((opt) => String(opt).trim()).filter(Boolean);
    }

    return String(optionsRaw || '')
        .split(',')
        .map((opt) => opt.trim())
        .filter(Boolean);
}

export function parseBooleanFlag(value) {
    return String(value || '').trim().toLowerCase() === 'y';
}

export function formatErrorDetails(error) {
    if (error instanceof Error) {
        return error.stack || error.message;
    }

    if (typeof error === 'string') {
        return error;
    }

    try {
        return JSON.stringify(error, null, 2);
    } catch {
        return String(error);
    }
}

export function normalizeLookupText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}

export function normalizeLookupNumber(value) {
    return String(value || '').trim();
}

export function loadScoreEntries() {
    const scoreData = JSON.parse(readRequiredTextFile(scoreFilePath, 'Score file'));
    const entries = Array.isArray(scoreData.puntuacion) ? scoreData.puntuacion : [];

    return {
        scoreData,
        entries,
    };
}

export function findScoreEntry(entries, voter) {
    const normalizedName = normalizeLookupText(voter.name);
    const normalizedNumber = normalizeLookupNumber(voter.number);

    return entries.find((entry) => {
        const matchesName =
            normalizedName && normalizeLookupText(entry.wanombre) === normalizedName;
        const matchesNumber =
            normalizedNumber && normalizeLookupNumber(entry.wanumber) === normalizedNumber;

        return matchesName || matchesNumber;
    });
}

export function persistMissingScoreEntries(scoreData, missingEntries) {
    if (missingEntries.length === 0) {
        return;
    }

    if (!Array.isArray(scoreData.puntuacion)) {
        scoreData.puntuacion = [];
    }

    scoreData.puntuacion.push(...missingEntries);
    fs.writeFileSync(scoreFilePath, `${JSON.stringify(scoreData, null, 4)}\n`, 'utf8');
}

export function getConfiguredSeasons(config) {
    const seasons = Array.isArray(config.seasons) ? config.seasons : [];

    if (seasons.length === 0) {
        throw new Error('No seasons were found in config.json under "seasons".');
    }

    return seasons;
}

export function resolveSeasonIndex(config, requestedSeason) {
    const seasons = getConfiguredSeasons(config);

    let seasonToFind = requestedSeason;
    if (!seasonToFind && config.default) {
        seasonToFind = config.default;
    }

    if (!seasonToFind) {
        return 0;
    }

    const seasonIndex = seasons.findIndex(
        (item) => String(item.season).toLowerCase() === String(seasonToFind).toLowerCase()
    );

    if (seasonIndex < 0) {
        throw new Error(
            `Season "${seasonToFind}" not found. Available seasons: ${seasons
                .map((item) => item.season)
                .join(', ')}`
        );
    }

    return seasonIndex;
}

export function isDateInSeasonRange(dateStr, startDateStr, endDateStr) {
    const [playMonth, playDay] = dateStr.split('-').map(Number);
    const [startMonth, startDay] = startDateStr.split('-').map(Number);
    const [endMonth, endDay] = endDateStr.split('-').map(Number);

    if (startMonth < endMonth) {
        // Normal range (within same year, e.g., 04-01 to 09-30)
        if (playMonth < startMonth || playMonth > endMonth) {
            return false;
        }
        if (playMonth === startMonth && playDay < startDay) {
            return false;
        }
        if (playMonth === endMonth && playDay > endDay) {
            return false;
        }
        return true;
    } else if (startMonth > endMonth) {
        // Wrapped range (e.g., 10-01 to 03-31)
        // Match if: (month >= startMonth) OR (month <= endMonth)
        if (playMonth > startMonth || playMonth < endMonth) {
            return true;
        }
        if (playMonth === startMonth && playDay >= startDay) {
            return true;
        }
        if (playMonth === endMonth && playDay <= endDay) {
            return true;
        }
        return false;
    } else {
        // startMonth === endMonth (entire month range)
        if (playMonth !== startMonth) {
            return false;
        }
        if (playDay < startDay || playDay > endDay) {
            return false;
        }
        return true;
    }
}

export function resolveSeasonByDate(config, playDate) {
    const seasons = getConfiguredSeasons(config);

    const month = String(playDate.getMonth() + 1).padStart(2, '0');
    const day = String(playDate.getDate()).padStart(2, '0');
    const dateStr = `${month}-${day}`;

    const matchingSeason = seasons.find((season) => {
        const startDate = String(season.startDate || '');
        const endDate = String(season.endDate || '');

        if (!startDate || !endDate) {
            return false;
        }

        return isDateInSeasonRange(dateStr, startDate, endDate);
    });

    if (!matchingSeason) {
        throw new Error(
            `No matching season found for date ${dateStr}. Check season date ranges in config.json.`
        );
    }

    return matchingSeason;
}

export function resolveSeasonSelection(config, playDate, requestedSeason) {
    const seasonIndex = requestedSeason
        ? resolveSeasonIndex(config, requestedSeason)
        : getConfiguredSeasons(config).findIndex(
            (season) => season.season === resolveSeasonByDate(config, playDate).season
        );

    return {
        seasonIndex,
        season: config.seasons[seasonIndex],
    };
}

export function getRulesContent() {
    const reglamentoPath = path.join(workspaceRoot, 'reglamento.md');

    if (!fs.existsSync(reglamentoPath)) {
        return null;
    }

    return fs.readFileSync(reglamentoPath, 'utf8');
}

export async function runAutomatedConvocadosFlow(wsaHdl, options = {}) {
    const { profileConfig, profileKey } = loadProfileConfig(options.profileKey);

    if (!profileConfig.convocados) {
        throw new Error(`"convocados" section was not found in config.json under "${profileKey}".`);
    }

    const convocadosConfig = profileConfig.convocados;
    const messageFile = convocadosConfig.messageFile;

    if (!messageFile) {
        throw new Error(`"messageFile" was not found in config.json under "${profileKey}.convocados".`);
    }

    const messagePath = path.join(workspaceRoot, messageFile);
    const message = readRequiredTextFile(messagePath, 'Message file');
    const groupName = profileConfig.group;

    if (!groupName) {
        throw new Error(`"group" was not found in config.json under "${profileKey}".`);
    }

    console.log('\nMessage to send:\n');
    console.log(message);

    await wsaHdl.sendMessage(groupName, message);

    console.log('Automated convocados flow completed successfully.');
}

export function getAutomatedConvocatoriaContext(options = {}) {
    const { configPath, rootConfig, profileConfig, profileKey } = loadProfileConfig(options.profileKey);

    if (!profileConfig.convocatoria) {
        throw new Error(`"convocatoria" section was not found in config.json under "${profileKey}".`);
    }

    const convocatoriaConfig = profileConfig.convocatoria;
    const messageFile = convocatoriaConfig.messageFile;

    if (!messageFile) {
        throw new Error(`"messageFile" was not found in config.json under "${profileKey}.convocatoria".`);
    }

    const messagePath = path.join(workspaceRoot, messageFile);

    //! For testing purposes, we can set a fixed play date. In production, this would likely be the next upcoming Thursday.
    const playDate = getNextThursday(new Date());
    const renderedDate = formatDateForMessage(playDate);
    const { seasonIndex, season } = resolveSeasonSelection(
        convocatoriaConfig,
        playDate,
        options.seasonName,
    );

    const variables = {
        DATE: renderedDate,
        TIME: season.TIME,
        LOCATION: season.LOCATION,
        LOCATION_URL: season.LOCATION_URL,
        SEASON: season.season,
        WEEK_NUMBER: season.WEEK_NUMBER,
        YELLOW_CARDS_LATE: season.YELLOW_CARDS_LATE,
        RED_CARDS_LATE: season.RED_CARDS_LATE,
        RED_CARDS_PAYMENT: season.RED_CARDS_PAYMENT,
    };

    const message = renderTemplate(readRequiredTextFile(messagePath, 'Message file'), variables);

    const groupName = profileConfig.group;
    if (!groupName) {
        throw new Error(`"group" was not found in config.json under "${profileKey}".`);
    }

    const pollConfig = convocatoriaConfig.poll || {};
    const pollQuestion = renderTemplate(String(pollConfig.question || ''), variables);
    const pollOptions = parseOptions(pollConfig.options);
    const allowMultipleAnswers = parseBooleanFlag(pollConfig.multiple_options);
    const pollAnswer = parseOptions(pollConfig.answer);

    if (!pollQuestion) {
        throw new Error('"poll.question" is required in config.json under "convocatoria".');
    }

    if (pollOptions.length < 2) {
        throw new Error('"poll.options" must include at least 2 options.');
    }

    if (pollAnswer.length === 0) {
        throw new Error('"poll.answer" must include at least one option value.');
    }

    return {
        configPath,
        rootConfig,
        profileConfig,
        profileKey,
        convocatoriaConfig,
        seasonIndex,
        season,
        playDate,
        message,
        groupName,
        pollQuestion,
        pollOptions,
        allowMultipleAnswers,
        pollAnswer,
    };
}

export async function runAutomatedConvocatoriaFlow(wsaHdl, options = {}) {
    const {
        configPath,
        rootConfig,
        profileKey,
        convocatoriaConfig,
        seasonIndex,
        season,
        message,
        groupName,
        pollQuestion,
        pollOptions,
        allowMultipleAnswers,
        pollAnswer,
    } = getAutomatedConvocatoriaContext(options);

    console.log('\nMessage to send:\n');
    console.log(message);
    const rulesContent = season.INCLUDE_RULES ? getRulesContent() : null;

    if (rulesContent) {
        console.log('\nRules to send:\n');
        console.log(rulesContent);
    }
    
    console.log('\nPoll to create:');
    console.log(`Question: ${pollQuestion}`);
    console.log(`Options: ${pollOptions.join(', ')}`);
    console.log(`Allow multiple answers: ${allowMultipleAnswers ? 'yes' : 'no'}`);
    console.log(`Vote answer(s): ${pollAnswer.join(', ')}\n`);

    await wsaHdl.sendMessage(groupName, message);

    if (rulesContent) {
        await wsaHdl.sendMessage(groupName, rulesContent);
    }

    const createdPoll = await wsaHdl.createPoll(groupName, pollQuestion, pollOptions, {
        allowMultipleAnswers,
    });
    try {
        await wsaHdl.voteOnPoll(groupName, pollQuestion, pollAnswer, {
            pollMessageId: wsaHdl.getSerializedMessageId(createdPoll),
        });
    } finally {
        // The convocatoria is already published, so advance the week even if voting fails
        const currentWeekNumber = Number(convocatoriaConfig.seasons[seasonIndex].WEEK_NUMBER);
        if (!Number.isFinite(currentWeekNumber)) {
            throw new Error(
                `WEEK_NUMBER for season "${season.season}" is not a valid number.`
            );
        }

        convocatoriaConfig.seasons[seasonIndex].WEEK_NUMBER = currentWeekNumber + 1;
        fs.writeFileSync(configPath, `${JSON.stringify(rootConfig, null, 4)}\n`, 'utf8');
        console.log(
            `Updated config.json: profile "${profileKey}", season "${season.season}" WEEK_NUMBER is now ${convocatoriaConfig.seasons[seasonIndex].WEEK_NUMBER}.`
        );
    }

    console.log('Automated convocatoria flow completed successfully.');
}

export async function runAutomatedPollVotesFlow(wsaHdl, options = {}) {
    const { playDate, groupName, pollQuestion, pollAnswer } = getAutomatedConvocatoriaContext(options);
    const pollQuestionToLookup = String(options.pollQuestion || '').trim() || pollQuestion;
    const yesOption = pollAnswer[0] || 'Sí';
    const voters = await wsaHdl.getPollOptionVoters(groupName, pollQuestionToLookup, yesOption);
    const { scoreData, entries } = loadScoreEntries();
    const missingEntries = [];

    console.log('\nPoll lookup details:');
    console.log(`Play date: ${formatDateForMessage(playDate)}`);
    console.log(`Poll: ${pollQuestionToLookup}`);
    console.log(`Option: ${yesOption}`);

    console.log('\nVotes:');
    if (voters.length === 0) {
        console.log('No voters found.');
        return;
    }

    for (const voter of voters) {
        const matchedEntry = findScoreEntry(entries, voter);

        if (matchedEntry) {
            console.log(`- ${matchedEntry.nombre} (${matchedEntry.puntaje})`);
            continue;
        }

        const newEntry = {
            nombre: voter.name,
            wanombre: voter.name,
            wanumber: voter.number,
            puntaje: defaultPuntaje,
        };

        entries.push(newEntry);
        missingEntries.push(newEntry);
        console.log(`- ${voter.name} (${defaultPuntaje})`);
    }

    persistMissingScoreEntries(scoreData, missingEntries);

    if (missingEntries.length > 0) {
        console.log(`\nAdded ${missingEntries.length} voter(s) to puntuacion.json with default puntaje ${defaultPuntaje}.`);
    }
}

export async function runAutomatedGroupMembersFlow(wsaHdl, options = {}) {
    const { profileConfig, profileKey } = loadProfileConfig(options.profileKey);
    const groupName = profileConfig.group;

    if (!groupName) {
        throw new Error(`"group" was not found in config.json under "${profileKey}".`);
    }

    const members = await wsaHdl.getGroupParticipants(groupName);
    printGroupMembers(groupName, members);
}

export function printGroupMembers(groupName, members) {
    console.log(`\nMembers of "${groupName}" (${members.length}):`);
    for (const member of members) {
        console.log(`- ${member.name} (${member.number})${member.isAdmin ? ' [admin]' : ''}`);
    }
}
