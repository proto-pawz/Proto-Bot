import {
    ApplicationIntegrationType,
    InteractionContextType,
    SlashCommandBuilder
} from 'discord.js';

import {
    execute as executeUser,
    subcommand as userSubcommand
} from './robloxuser.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('roblox')
    .setDescription('Roblox utilities')
    .addSubcommand(userSubcommand)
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
    if (interaction.options.getSubcommand() === 'user')
        return executeUser(interaction);
}

export default { global, data, execute };
