import {
    ApplicationIntegrationType,
    ContainerBuilder,
    InteractionContextType,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    SlashCommandBuilder,
    TextDisplayBuilder
} from 'discord.js';

export const global = true;

const LANGUAGES = {
    en: 'English',
    es: 'Spanish',
    fr: 'French',
    de: 'German',
    it: 'Italian',
    pt: 'Portuguese',
    ru: 'Russian',
    ja: 'Japanese',
    ko: 'Korean',
    'zh-CN': 'Chinese (Simplified)',
    'zh-TW': 'Chinese (Traditional)',
    ar: 'Arabic',
    hi: 'Hindi',
    bn: 'Bengali',
    id: 'Indonesian',
    nl: 'Dutch',
    pl: 'Polish',
    tr: 'Turkish',
    vi: 'Vietnamese',
    th: 'Thai',
    sv: 'Swedish',
    no: 'Norwegian',
    da: 'Danish',
    el: 'Greek',
    he: 'Hebrew'
};

const LANGUAGE_CHOICES = Object.entries(LANGUAGES)
    .map(([value, name]) => ({ name, value }));

export const data = new SlashCommandBuilder()
    .setName('translate')
    .setDescription('Translate text into another language.')
    .addStringOption(option => option
        .setName('input')
        .setDescription('The text to translate.')
        .setMaxLength(2000)
        .setRequired(true)
    )
    .addStringOption(option => option
        .setName('inputlang')
        .setDescription('Language of the input text (auto-detected if omitted).')
        .setRequired(false)
        .addChoices(...LANGUAGE_CHOICES)
    )
    .addStringOption(option => option
        .setName('outputlang')
        .setDescription('Language to translate the text into.')
        .setRequired(true)
        .addChoices(...LANGUAGE_CHOICES)
    )
    .setIntegrationTypes(
        ApplicationIntegrationType.GuildInstall,
        ApplicationIntegrationType.UserInstall
    )
    .setContexts(
        InteractionContextType.Guild,
        InteractionContextType.BotDM,
        InteractionContextType.PrivateChannel
    );

const FLAGS = MessageFlags.IsComponentsV2;
const ACCENT = 0xD3D6F1;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT = 15_000;
const TRANSLATE_HOSTS = [
    'https://translate.googleapis.com',
    'https://translate.google.com'
];

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function languageName(code) {
    if (!code)
        return 'Unknown';

    if (LANGUAGES[code])
        return LANGUAGES[code];

    try {
        return new Intl.DisplayNames(['en'], { type: 'language' }).of(code)
            ?? code.toUpperCase();
    }
    catch {
        return code.toUpperCase();
    }
}

function truncate(text, maxLength = 3500) {
    return text.length > maxLength
        ? `${text.slice(0, maxLength - 1)}…`
        : text;
}

function parseGoogleResponse(data) {
    const translated = (data?.[0] ?? [])
        .map(part => part?.[0] ?? '')
        .join('')
        .trim();

    if (!translated)
        throw new Error('Translation service returned an empty result.');

    return {
        translated,
        detected: typeof data?.[2] === 'string' ? data[2] : null
    };
}

async function requestGoogle(text, source, target, host) {
    const url = new URL('/translate_a/single', host);
    url.searchParams.set('client', 'gtx');
    url.searchParams.set('sl', source);
    url.searchParams.set('tl', target);
    url.searchParams.set('dt', 't');
    url.searchParams.set('q', text);

    const response = await fetch(url, {
        headers: {
            'User-Agent': USER_AGENT,
            'Accept': 'application/json,text/plain,*/*'
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });

    if (!response.ok)
        throw new Error(`Translation service returned HTTP ${response.status}.`);

    return parseGoogleResponse(await response.json());
}

async function requestMyMemory(text, source, target) {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.searchParams.set('q', text);
    url.searchParams.set('langpair', `${source}|${target}`);

    const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });

    if (!response.ok)
        throw new Error(`Translation service returned HTTP ${response.status}.`);

    const data = await response.json();
    const translated = data?.responseData?.translatedText?.trim();

    if (data?.responseStatus !== 200 || !translated)
        throw new Error('Translation service returned an empty result.');

    return { translated, detected: source };
}

async function translateText(text, source, target) {
    let lastError;

    for (const host of TRANSLATE_HOSTS) {
        try {
            return await requestGoogle(text, source, target, host);
        }
        catch (error) {
            lastError = error;
        }
    }

    // MyMemory cannot auto-detect, so only use it when the source is known.
    if (source !== 'auto') {
        try {
            return await requestMyMemory(text, source, target);
        }
        catch (error) {
            lastError = error;
        }
    }

    throw lastError ?? new Error('Translation failed.');
}

function createContainer(input, result, source, target) {
    const sourceLabel = source === 'auto'
        ? `Auto-detected: ${languageName(result.detected)}`
        : languageName(source);
    const targetLabel = languageName(target);

    return new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('### 🌐 Translation')
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**Before** — ${sourceLabel}\n>>> ${truncate(input)}`
            )
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**After** — ${targetLabel}\n>>> ${truncate(result.translated)}`
            )
        );
}

function createError(content) {
    return new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(content)
        );
}

export async function execute(interaction) {
    const input = interaction.options.getString('input', true).trim();
    const source = interaction.options.getString('inputlang') ?? 'auto';
    const target = interaction.options.getString('outputlang', true);

    if (!input) {
        return interaction.reply({
            components: [createError('❌ Provide some text to translate.')],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }

    await interaction.deferReply({ flags: FLAGS });

    try {
        const result = await translateText(input, source, target);

        await interaction.editReply({
            components: [createContainer(input, result, source, target)],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('translate command failed:', error);

        await interaction.editReply({
            components: [createError('❌ Could not translate that text. Please try again.')],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
}

export default { global, data, execute };
