import {
    ApplicationIntegrationType,
    InteractionContextType,
    SlashCommandBuilder
} from 'discord.js';

import {
    execute as executeUser,
    subcommand as userSubcommand
} from './minecraftuser.js';
import {
    execute as executeServer,
    subcommand as serverSubcommand
} from './minecraftserver.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('minecraft')
    .setDescription('Minecraft utilities')
    .addSubcommand(userSubcommand)
    .addSubcommand(serverSubcommand)
    .setIntegrationTypes(
        ApplicationIntegrationType.GuildInstall,
        ApplicationIntegrationType.UserInstall
    )
    .setContexts(
        InteractionContextType.Guild,
        InteractionContextType.BotDM,
        InteractionContextType.PrivateChannel
    );

export async function execute(interaction) {
    const subcommandName = interaction.options.getSubcommand();

    if (subcommandName === 'user')
        return executeUser(interaction);

    if (subcommandName === 'server')
        return executeServer(interaction);
}

export default { global, data, execute };
