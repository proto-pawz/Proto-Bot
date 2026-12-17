import {
    ApplicationIntegrationType,
    InteractionContextType,
    PermissionFlagsBits,
    SlashCommandBuilder
} from 'discord.js';

import {
    execute as executeMessages,
    subcommand as messagesSubcommand
} from './loggingmessages.js';
import {
    execute as executeServer,
    subcommand as serverSubcommand
} from './loggingserver.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('logging')
    .setDescription('Configure moderation logging')
    .addSubcommand(messagesSubcommand)
    .addSubcommand(serverSubcommand)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setIntegrationTypes(
        ApplicationIntegrationType.GuildInstall
    )
    .setContexts(
        InteractionContextType.Guild
    );

export async function execute(interaction) {
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'messages')
        return executeMessages(interaction);

    if (subcommand === 'server')
        return executeServer(interaction);
}

export default { global, data, execute };
