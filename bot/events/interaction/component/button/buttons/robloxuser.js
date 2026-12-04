import { MessageFlags } from 'discord.js';

import {
    buildAvatarTemplate,
    buildPage,
    ensureGroupDetails,
    ensureSocialDetails,
    paginateSocialList,
    socialActionView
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

    const socialView = socialActionView(data.action);

    if (socialView) {
        paginateSocialList(state, socialView, data.action);
        state.view = socialView;
    }
    else {
        const index = state.groupIndex ?? 0;
        const count = state.data.groups.length;

        if (count > 1) {
            if (data.action.endsWith('-prev'))
                state.groupIndex = Math.max(0, index - 1);
            else if (data.action.endsWith('-next'))
                state.groupIndex = Math.min(count - 1, index + 1);
        }

        state.view = 'groups';
    }

    try {
        if (socialView)
            await ensureSocialDetails(state, socialView);
        else
            await ensureGroupDetails(state);

        await interaction.editReply(buildPage(state));
    }
    catch (error) {
        console.error(
            `Roblox ${socialView ?? 'group'} pagination failed:`,
            error
        );

        return interaction.followUp({
            content: `❌ Could not load that ${socialView ? 'page' : 'group'}. Please try again.`,
            flags: MessageFlags.Ephemeral
        });
    }
}
