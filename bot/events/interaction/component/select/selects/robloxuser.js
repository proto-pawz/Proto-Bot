import { MessageFlags } from 'discord.js';

import {
    buildPage,
    createSelectId,
    ensureGroupDetails,
    ensureSocialDetails,
    isSocialView,
    isValidView
} from '../../../../../commands/roblox/robloxuser.js';

/**
 * Handles the view selector for /roblox user.
 * @param {import('discord.js').StringSelectMenuInteraction} interaction
 * @param {object} data
 * @param {object} data.state
 */
export async function execute(interaction, data) {
    // Acknowledge first so Discord does not time out the interaction.
    await interaction.deferUpdate();

    const state = data?.state;

    if (!state || interaction.user.id !== state.userId) {
        if (state)
            createSelectId(state, interaction.customId);

        return interaction.followUp({
            content: '❌ Run `/roblox user` to open your own results.',
            flags: MessageFlags.Ephemeral
        });
    }

    const view = interaction.values?.[0];

    if (!isValidView(view)) {
        createSelectId(state, interaction.customId);
        return;
    }

    state.view = view;
    state.selectId = createSelectId(state);

    if (isSocialView(view))
        await ensureSocialDetails(state, view);
    else
        await ensureGroupDetails(state);

    await interaction.editReply(buildPage(state));
}
