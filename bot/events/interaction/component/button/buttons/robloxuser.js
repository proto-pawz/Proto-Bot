import { MessageFlags } from 'discord.js';

import {
    buildAvatarTemplate,
    buildPage,
    ensureGroupDetails
} from '../../../../../commands/roblox/robloxuser.js';

/**
 * Handles the pagination and template buttons for /roblox user.
 * @param {import('discord.js').ButtonInteraction} interaction
 * @param {object} data
 * @param {object} data.state
 * @param {string} data.action
 */
export async function execute(interaction, data) {
    const state = data?.state;

    if (!state || interaction.user.id !== state.userId) {
        return interaction.reply({
            content: '❌ Run `/roblox user` to open your own results.',
            flags: MessageFlags.Ephemeral
        });
    }

    if (data.action === 'template') {
        return interaction.reply({
            content: `\`\`\`\n${buildAvatarTemplate(state)}\n\`\`\``,
            flags: MessageFlags.Ephemeral
        });
    }

    // Acknowledge first so Discord does not time out the interaction.
    await interaction.deferUpdate();

    if (data.action === 'group-delete')
        return interaction.deleteReply();

    const count = state.data.groups.length;

    if (count) {
        const index = state.groupIndex ?? 0;

        if (data.action === 'group-prev')
            state.groupIndex = Math.max(0, index - 1);
        else if (data.action === 'group-next')
            state.groupIndex = Math.min(count - 1, index + 1);
    }

    state.view = 'groups';

    try {
        await ensureGroupDetails(state);
        await interaction.editReply(buildPage(state));
    }
    catch (error) {
        console.error('Roblox groups pagination failed:', error);

        return interaction.followUp({
            content: '❌ Could not load that group. Please try again.',
            flags: MessageFlags.Ephemeral
        });
    }
}
