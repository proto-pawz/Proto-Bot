import {
    ApplicationIntegrationType,
    ContainerBuilder,
    InteractionContextType,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    SlashCommandBuilder,
    TextDisplayBuilder
} from 'discord.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('discord')
    .setDescription('Discord utilities.')
    .addSubcommand(subcommand => subcommand
        .setName('pfp')
        .setDescription('Show a Discord user\'s avatar as an image.')
        .addUserOption(option => option
            .setName('user')
            .setDescription('The user whose avatar to show. Defaults to you.')
            .setRequired(false)
        )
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

function getAvatarUrl(user) {
    const animated = user.avatar?.startsWith('a_') ?? false;

    return user.displayAvatarURL({
        extension: animated ? 'gif' : 'png',
        size: 1024
    });
}

function createContainer(user) {
    const profileUrl = `https://discord.com/users/${user.id}`;
    const avatarUrl = getAvatarUrl(user);

    return new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### [${user.username}](${profileUrl})`)
        )
        .addSeparatorComponents(
            new SeparatorBuilder()
                .setDivider(true)
                .setSpacing(SeparatorSpacingSize.Small)
        )
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL(avatarUrl)
                    .setDescription(`Avatar of ${user.username}`)
            )
        );
}

export async function execute(interaction) {
    const user = interaction.options.getUser('user') ?? interaction.user;

    await interaction.reply({
        components: [createContainer(user)],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    });
}

export default { global, data, execute };
