import { MessageFlags } from 'discord.js';

import {
    buildAvatarTemplate,
    buildPage,
    ensureFriendDetails,
    ensureGroupDetails,
    friendPageCount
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

    if (data.action.endsWith('-delete'))
        return interaction.deleteReply();

    const isFriends = data.action.startsWith('friend-');
    const count = isFriends ? friendPageCount(state) : state.data.groups.length;
    const indexKey = isFriends ? 'friendIndex' : 'groupIndex';

    if (count > 1) {
        const index = state[indexKey] ?? 0;

        if (data.action.endsWith('-prev'))
            state[indexKey] = Math.max(0, index - 1);
        else if (data.action.endsWith('-next'))
            state[indexKey] = Math.min(count - 1, index + 1);
    }

    state.view = isFriends ? 'friends' : 'groups';

    try {
        if (isFriends)
            await ensureFriendDetails(state);
        else
            await ensureGroupDetails(state);

        await interaction.editReply(buildPage(state));
    }
    catch (error) {
        console.error(
            `Roblox ${isFriends ? 'friends' : 'groups'} pagination failed:`,
            error
        );

        return interaction.followUp({
            content: `❌ Could not load that ${isFriends ? 'friend' : 'group'}. Please try again.`,
            flags: MessageFlags.Ephemeral
        });
    }
}
