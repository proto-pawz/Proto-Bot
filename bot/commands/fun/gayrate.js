import {
    ApplicationIntegrationType,
    InteractionContextType,
    SlashCommandBuilder
} from 'discord.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('gayrate')
    .setDescription('Rate how gay a user is.')
    .addUserOption(option => option
        .setName('user')
        .setDescription('The user you want to rate.')
        .setRequired(true)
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

function getResult(percent) {
    if (percent === 0)
        return 'Not gay at all.';

    if (percent <= 49)
        return 'Not really that gay.';

    if (percent === 50)
        return 'Half gay, pick already.';

    if (percent <= 69)
        return 'Quite gay, but not fully.';

    if (percent <= 89)
        return 'What A gay noob.';

    if (percent <= 99)
        return 'Wow, you\'re so gay bro.';

    if (percent === 100)
        return 'Ultimate gay person, you are fucking gay as hell';

    return 'Wow, you really got this? How can one be gayer than gay, holy shit. Well, congratulations I guess..';
}

export async function execute(interaction) {
    const target = interaction.options.getUser('user', true);
    const percent = Math.floor(Math.random() * 101) + 1;

    await interaction.reply({
        content: `:rainbow_flag:${target} is ${percent}% gay. ${getResult(percent)}:rainbow_flag:`,
        allowedMentions: { parse: ['users'] }
    });
}

export default { global, data, execute };
