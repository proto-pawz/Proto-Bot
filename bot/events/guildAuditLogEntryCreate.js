import {
    AuditLogEvent,
    ChannelType,
    ContainerBuilder,
    Events,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    escapeMarkdown
} from 'discord.js';

import {
    getServerLogChannel,
    isDatabaseConfigured
} from '../database/logging.js';

export const name = Events.GuildAuditLogEntryCreate;

const FLAGS = MessageFlags.IsComponentsV2;
const ACCENT = 0x5865F2;
const MAX = 900;

const ACTION_NAMES = {
    [AuditLogEvent.GuildUpdate]: 'Server updated',
    [AuditLogEvent.ChannelCreate]: 'Channel created',
    [AuditLogEvent.ChannelUpdate]: 'Channel updated',
    [AuditLogEvent.ChannelDelete]: 'Channel deleted',
    [AuditLogEvent.ChannelOverwriteCreate]: 'Channel permission overwrite created',
    [AuditLogEvent.ChannelOverwriteUpdate]: 'Channel permission overwrite updated',
    [AuditLogEvent.ChannelOverwriteDelete]: 'Channel permission overwrite deleted',
    [AuditLogEvent.MemberKick]: 'Member kicked',
    [AuditLogEvent.MemberPrune]: 'Members pruned',
    [AuditLogEvent.MemberBanAdd]: 'Member banned',
    [AuditLogEvent.MemberBanRemove]: 'Member unbanned',
    [AuditLogEvent.MemberUpdate]: 'Member updated',
    [AuditLogEvent.MemberRoleUpdate]: 'Member roles updated',
    [AuditLogEvent.MemberMove]: 'Member moved',
    [AuditLogEvent.MemberDisconnect]: 'Member disconnected',
    [AuditLogEvent.BotAdd]: 'Bot added',
    [AuditLogEvent.RoleCreate]: 'Role created',
    [AuditLogEvent.RoleUpdate]: 'Role updated',
    [AuditLogEvent.RoleDelete]: 'Role deleted',
    [AuditLogEvent.InviteCreate]: 'Invite created',
    [AuditLogEvent.InviteUpdate]: 'Invite updated',
    [AuditLogEvent.InviteDelete]: 'Invite deleted',
    [AuditLogEvent.WebhookCreate]: 'Webhook created',
    [AuditLogEvent.WebhookUpdate]: 'Webhook updated',
    [AuditLogEvent.WebhookDelete]: 'Webhook deleted',
    [AuditLogEvent.EmojiCreate]: 'Emoji created',
    [AuditLogEvent.EmojiUpdate]: 'Emoji updated',
    [AuditLogEvent.EmojiDelete]: 'Emoji deleted',
    [AuditLogEvent.MessagePin]: 'Message pinned',
    [AuditLogEvent.MessageUnpin]: 'Message unpinned',
    [AuditLogEvent.IntegrationCreate]: 'Integration created',
    [AuditLogEvent.IntegrationUpdate]: 'Integration updated',
    [AuditLogEvent.IntegrationDelete]: 'Integration deleted',
    [AuditLogEvent.StageInstanceCreate]: 'Stage instance created',
    [AuditLogEvent.StageInstanceUpdate]: 'Stage instance updated',
    [AuditLogEvent.StageInstanceDelete]: 'Stage instance deleted',
    [AuditLogEvent.StickerCreate]: 'Sticker created',
    [AuditLogEvent.StickerUpdate]: 'Sticker updated',
    [AuditLogEvent.StickerDelete]: 'Sticker deleted',
    [AuditLogEvent.GuildScheduledEventCreate]: 'Scheduled event created',
    [AuditLogEvent.GuildScheduledEventUpdate]: 'Scheduled event updated',
    [AuditLogEvent.GuildScheduledEventDelete]: 'Scheduled event deleted',
    [AuditLogEvent.ThreadCreate]: 'Thread created',
    [AuditLogEvent.ThreadUpdate]: 'Thread updated',
    [AuditLogEvent.ThreadDelete]: 'Thread deleted',
    [AuditLogEvent.ApplicationCommandPermissionUpdate]: 'Command permissions updated',
    [AuditLogEvent.SoundboardSoundCreate]: 'Soundboard sound created',
    [AuditLogEvent.SoundboardSoundUpdate]: 'Soundboard sound updated',
    [AuditLogEvent.SoundboardSoundDelete]: 'Soundboard sound deleted',
    [AuditLogEvent.AutoModerationRuleCreate]: 'AutoMod rule created',
    [AuditLogEvent.AutoModerationRuleUpdate]: 'AutoMod rule updated',
    [AuditLogEvent.AutoModerationRuleDelete]: 'AutoMod rule deleted',
    [AuditLogEvent.AutoModerationBlockMessage]: 'AutoMod blocked a message',
    [AuditLogEvent.AutoModerationFlagToChannel]: 'AutoMod flagged a message',
    [AuditLogEvent.AutoModerationUserCommunicationDisabled]: 'Member timed out',
    [AuditLogEvent.CreatorMonetizationRequestCreated]: 'Creator monetization request created',
    [AuditLogEvent.CreatorMonetizationTermsAccepted]: 'Creator monetization terms accepted',
    [AuditLogEvent.OnboardingPromptCreate]: 'Onboarding prompt created',
    [AuditLogEvent.OnboardingPromptUpdate]: 'Onboarding prompt updated',
    [AuditLogEvent.OnboardingPromptDelete]: 'Onboarding prompt deleted',
    [AuditLogEvent.OnboardingCreate]: 'Onboarding created',
    [AuditLogEvent.OnboardingUpdate]: 'Onboarding updated',
    [AuditLogEvent.HomeSettingsCreate]: 'Server guide created',
    [AuditLogEvent.HomeSettingsUpdate]: 'Server guide updated'
};

const IGNORED_ACTIONS = new Set([
    AuditLogEvent.MessageDelete,
    AuditLogEvent.MessageBulkDelete
]);

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function clean(value, max = MAX) {
    if (value === null || value === undefined)
        return '—';

    let text;

    if (typeof value === 'string')
        text = value;
    else if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'bigint')
        text = String(value);
    else
        text = JSON.stringify(value);

    text = text.replace(/\s+/g, ' ').trim();

    if (!text)
        return '—';

    const escaped = escapeMarkdown(text, {
        heading: true,
        maskedLink: true,
        numberedList: true,
        bulletedList: true
    });

    return escaped.length > max ? `${escaped.slice(0, max - 1)}…` : escaped;
}

function channelTypeName(type) {
    const names = {
        [ChannelType.GuildText]: 'Text channel',
        [ChannelType.GuildVoice]: 'Voice channel',
        [ChannelType.GuildCategory]: 'Category',
        [ChannelType.GuildAnnouncement]: 'Announcement channel',
        [ChannelType.AnnouncementThread]: 'Announcement thread',
        [ChannelType.PublicThread]: 'Public thread',
        [ChannelType.PrivateThread]: 'Private thread',
        [ChannelType.GuildStageVoice]: 'Stage channel',
        [ChannelType.GuildForum]: 'Forum',
        [ChannelType.GuildMedia]: 'Media channel'
    };

    return names[type] ?? 'Channel';
}

function targetLabel(entry, guild) {
    const target = entry.target;
    const id = entry.targetId ? `\`${entry.targetId}\`` : null;

    if (!target) {
        if (id)
            return `Unknown target (${id})`;
        return 'Unknown target';
    }

    // Role
    if ('hoist' in target && 'mentionable' in target && 'position' in target)
        return `Role: <@&${target.id}> (${clean(target.name)})`;

    // Channel-like
    if ('type' in target && Object.values(ChannelType).includes(target.type)) {
        const kind = channelTypeName(target.type);
        const name = target.name ? clean(target.name) : 'unknown';
        return `${kind}: <#${target.id}> (${name})`;
    }

    // User / member
    if ('username' in target)
        return `User: <@${target.id}> (${clean(target.tag ?? target.username)})`;

    // Guild
    if (target.id === guild.id && 'name' in target)
        return `Server: ${clean(target.name)}`;

    // Generic named object (emoji, webhook, integration, etc.)
    if ('name' in target)
        return `${clean(target.constructor?.name ?? 'Target')}: ${clean(target.name)}${id ? ` (${id})` : ''}`;

    return id ? `Target ${id}` : 'Unknown target';
}

function formatChange(change) {
    const key = change.key;
    const before = clean(change.old);
    const after = clean(change.new);

    if (change.old === undefined)
        return `**${clean(key, 100)}:** ${after}`;
    if (change.new === undefined)
        return `**${clean(key, 100)}:** ${before} → _removed_`;

    return `**${clean(key, 100)}:** ${before} → ${after}`;
}

export async function execute(entry, guild) {
    if (!guild?.id || !entry)
        return;

    if (IGNORED_ACTIONS.has(entry.action))
        return;

    if (!isDatabaseConfigured())
        return;

    let channelId;

    try {
        channelId = await getServerLogChannel(guild.id);
    }
    catch (error) {
        console.error('Failed to load server log channel:', error);
        return;
    }

    if (!channelId)
        return;

    const channel = guild.channels.cache.get(channelId)
        ?? await guild.channels.fetch(channelId).catch(() => null);

    if (!channel?.isTextBased())
        return;

    let executor = entry.executor;

    if (!executor && entry.executorId)
        executor = await guild.client.users.fetch(entry.executorId).catch(() => null);

    const action = ACTION_NAMES[entry.action] ?? `Audit action ${entry.action}`;
    const time = Math.floor((entry.createdTimestamp || Date.now()) / 1000);
    const executorLabel = executor
        ? `${executor} (${clean(executor.tag ?? executor.username, 100)})`
        : entry.executorId
            ? `Unknown user (\`${entry.executorId}\`)`
            : 'Unknown';

    const lines = [
        `**Action:** ${clean(action, 120)}`,
        `**By:** ${executorLabel}`,
        `**Target:** ${targetLabel(entry, guild)}`,
        `**Time:** <t:${time}:F> (<t:${time}:R>)`
    ];

    if (entry.reason)
        lines.push(`**Reason:** ${clean(entry.reason, 300)}`);

    const container = new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('## Server log')
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(lines.join('\n'))
        );

    const changes = [...(entry.changes?.values?.() ?? entry.changes ?? [])]
        .slice(0, 12)
        .map(formatChange);

    if (changes.length) {
        container
            .addSeparatorComponents(separator())
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`### Changes\n${changes.join('\n')}`)
            );
    }

    try {
        await channel.send({
            components: [container],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Failed to send server log:', error);
    }
}
