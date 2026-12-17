import {
    AuditLogEvent,
    ChannelType,
    ContainerBuilder,
    Events,
    MessageFlags,
    PermissionFlagsBits,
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

const KEY_LABELS = {
    name: 'Name',
    topic: 'Topic',
    type: 'Type',
    nsfw: 'Age-restricted',
    bitrate: 'Bitrate',
    user_limit: 'User limit',
    rate_limit_per_user: 'Slowmode',
    position: 'Position',
    permission_overwrites: 'Permission overwrites',
    permissions: 'Permissions',
    color: 'Color',
    hoist: 'Displayed separately',
    mentionable: 'Mentionable',
    allow: 'Allowed permissions',
    deny: 'Denied permissions',
    icon_hash: 'Icon',
    splash_hash: 'Splash',
    owner_id: 'Owner',
    region: 'Region',
    afk_channel_id: 'AFK channel',
    afk_timeout: 'AFK timeout',
    mfa_level: '2FA requirement',
    verification_level: 'Verification level',
    explicit_content_filter: 'Explicit content filter',
    default_message_notifications: 'Default notifications',
    vanity_url_code: 'Vanity URL',
    premium_progress_bar_enabled: 'Boost progress bar',
    system_channel_id: 'System channel',
    rules_channel_id: 'Rules channel',
    public_updates_channel_id: 'Community updates channel',
    preferred_locale: 'Preferred language',
    description: 'Description',
    archived: 'Archived',
    auto_archive_duration: 'Auto-archive duration',
    locked: 'Locked',
    invitable: 'Invitable',
    code: 'Invite code',
    channel_id: 'Channel',
    inviter_id: 'Inviter',
    max_uses: 'Max uses',
    uses: 'Uses',
    max_age: 'Max age',
    temporary: 'Temporary',
    mute: 'Muted',
    deaf: 'Deafened',
    nick: 'Nickname',
    avatar_hash: 'Avatar',
    communication_disabled_until: 'Timeout until',
    flags: 'Flags',
    default_auto_archive_duration: 'Default auto-archive duration',
    $add: 'Roles added',
    $remove: 'Roles removed'
};

const PERMISSION_NAMES = Object.fromEntries(
    Object.entries(PermissionFlagsBits).map(([name, bit]) => [bit.toString(), name])
);

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function escapeText(text, max = MAX) {
    const value = String(text ?? '').replace(/\s+/g, ' ').trim();

    if (!value)
        return '—';

    const escaped = escapeMarkdown(value, {
        heading: true,
        maskedLink: true,
        numberedList: true,
        bulletedList: true
    });

    return escaped.length > max ? `${escaped.slice(0, max - 1)}…` : escaped;
}

function humanizeKey(key) {
    if (KEY_LABELS[key])
        return KEY_LABELS[key];

    return String(key)
        .replace(/^\$/, '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, char => char.toUpperCase());
}

function formatBool(value) {
    return value ? 'Yes' : 'No';
}

function formatColor(value) {
    if (typeof value !== 'number')
        return null;

    if (value === 0)
        return 'Default';

    return `#${value.toString(16).padStart(6, '0').toUpperCase()}`;
}

function formatDuration(seconds) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds))
        return null;

    if (seconds === 0)
        return 'Off';

    const units = [
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60],
        ['second', 1]
    ];

    for (const [name, size] of units) {
        if (seconds % size === 0) {
            const amount = seconds / size;
            return `${amount} ${name}${amount === 1 ? '' : 's'}`;
        }
    }

    return `${seconds} seconds`;
}

function formatPermissions(value) {
    if (value === null || value === undefined)
        return '—';

    const bitfield = typeof value === 'bigint' ? value : BigInt(value);
    if (bitfield === 0n)
        return 'None';

    const names = Object.entries(PERMISSION_NAMES)
        .filter(([bit]) => (bitfield & BigInt(bit)) === BigInt(bit))
        .map(([, name]) => name
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/V A D/g, 'VAD')
        );

    if (!names.length)
        return `Custom permissions (${bitfield.toString()})`;

    const shown = names.slice(0, 8);
    const extra = names.length - shown.length;
    return extra > 0
        ? `${shown.join(', ')}, +${extra} more`
        : shown.join(', ');
}

function formatIdList(value, formatter) {
    const items = Array.isArray(value) ? value : [value];
    const parts = items
        .map(formatter)
        .filter(Boolean);

    if (!parts.length)
        return null;

    return parts.join(', ');
}

function formatRoleLike(item) {
    if (!item || typeof item !== 'object')
        return null;

    const name = item.name ? escapeText(item.name, 80) : 'Unnamed role';
    if (item.id)
        return `${name} (<@&${item.id}>)`;

    return name;
}

function formatOverwrite(item) {
    if (!item || typeof item !== 'object')
        return null;

    const id = item.id;
    const type = item.type;
    let target = 'Unknown target';

    if (type === 0 && id)
        target = `Role <@&${id}>`;
    else if (type === 1 && id)
        target = `Member <@${id}>`;
    else if (id)
        target = `ID ${id}`;

    const parts = [target];

    if (item.allow !== undefined)
        parts.push(`Allow: ${formatPermissions(item.allow)}`);
    if (item.deny !== undefined)
        parts.push(`Deny: ${formatPermissions(item.deny)}`);

    return parts.join(' · ');
}

function formatChannelType(value) {
    if (typeof value !== 'number')
        return null;

    return channelTypeName(value);
}

function formatOverwriteTargetType(value) {
    if (value === 0)
        return 'Role';
    if (value === 1)
        return 'Member';

    return null;
}

function formatValue(key, value) {
    if (value === null || value === undefined)
        return '—';

    if (key === '$add' || key === '$remove') {
        const formatted = formatIdList(value, formatRoleLike);
        if (formatted)
            return formatted;
    }

    if (key === 'permission_overwrites') {
        const formatted = formatIdList(value, formatOverwrite);
        if (formatted)
            return formatted;
    }

    if (key === 'type') {
        const channelType = formatChannelType(value);
        if (channelType && channelType !== 'Channel')
            return channelType;

        const overwriteType = formatOverwriteTargetType(value);
        if (overwriteType)
            return overwriteType;
    }

    if (key === 'color')
        return formatColor(value) ?? escapeText(value);

    if (typeof value === 'boolean')
        return formatBool(value);

    if (key === 'communication_disabled_until' || key === 'timestamp') {
        const time = Date.parse(value);
        if (Number.isFinite(time))
            return `<t:${Math.floor(time / 1000)}:F>`;
    }

    if (key === 'rate_limit_per_user' || key === 'afk_timeout' || key === 'max_age') {
        const formatted = formatDuration(Number(value));
        if (formatted)
            return formatted;
    }

    if (key === 'auto_archive_duration' || key === 'default_auto_archive_duration') {
        const formatted = formatDuration(Number(value) * 60);
        if (formatted)
            return formatted;
    }

    if ((key === 'allow' || key === 'deny' || key === 'permissions') && (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint'))
        return formatPermissions(value);

    if (key === 'channel_id' && typeof value === 'string')
        return `<#${value}>`;

    if ((key === 'owner_id' || key === 'inviter_id') && typeof value === 'string')
        return `<@${value}>`;

    if (Array.isArray(value)) {
        if (!value.length)
            return 'None';

        const simple = value.every(item => ['string', 'number', 'boolean'].includes(typeof item));
        if (simple)
            return escapeText(value.join(', '));

        const formatted = value.map(item => {
            if (item && typeof item === 'object') {
                const role = formatRoleLike(item);
                if (role && item.name !== undefined)
                    return role;
                const overwrite = formatOverwrite(item);
                if (overwrite)
                    return overwrite;
            }
            return null;
        }).filter(Boolean);

        if (formatted.length === value.length)
            return formatted.join(', ');

        return `${value.length} item${value.length === 1 ? '' : 's'}`;
    }

    if (typeof value === 'object') {
        const overwrite = formatOverwrite(value);
        if ((key === 'permission_overwrites' || value.allow !== undefined || value.deny !== undefined) && overwrite)
            return overwrite;

        // Common Discord API shapes
        if (value.name && value.id)
            return `${escapeText(value.name, 80)} (${escapeText(value.id, 40)})`;
        if (value.id)
            return escapeText(value.id, 60);

        return `${Object.keys(value).length} values`;
    }

    return escapeText(value);
}

function formatChange(change) {
    const key = change.key;
    const label = escapeText(humanizeKey(key), 100);

    if (key === '$add' || key === '$remove') {
        const value = formatValue(key, change.new ?? change.old);
        return `**${label}:** ${value}`;
    }

    const before = formatValue(key, change.old);
    const after = formatValue(key, change.new);

    if (change.old === undefined)
        return `**${label}:** ${after}`;
    if (change.new === undefined)
        return `**${label}:** ${before} → _removed_`;

    return `**${label}:** ${before} → ${after}`;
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
        return `Role: <@&${target.id}> (${escapeText(target.name, 80)})`;

    // Channel-like
    if ('type' in target && Object.values(ChannelType).includes(target.type)) {
        const kind = channelTypeName(target.type);
        const name = target.name ? escapeText(target.name, 80) : 'unknown';
        return `${kind}: <#${target.id}> (${name})`;
    }

    // User / member
    if ('username' in target)
        return `User: <@${target.id}> (${escapeText(target.tag ?? target.username, 100)})`;

    // Guild
    if (target.id === guild.id && 'name' in target)
        return `Server: ${escapeText(target.name, 100)}`;

    // Generic named object (emoji, webhook, integration, etc.)
    if ('name' in target)
        return `${escapeText(target.constructor?.name ?? 'Target', 40)}: ${escapeText(target.name, 80)}${id ? ` (${id})` : ''}`;

    return id ? `Target ${id}` : 'Unknown target';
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
        ? `${executor} (${escapeText(executor.tag ?? executor.username, 100)})`
        : entry.executorId
            ? `Unknown user (\`${entry.executorId}\`)`
            : 'Unknown';

    const lines = [
        `**Action:** ${escapeText(action, 120)}`,
        `**By:** ${executorLabel}`,
        `**Target:** ${targetLabel(entry, guild)}`,
        `**Time:** <t:${time}:F> (<t:${time}:R>)`
    ];

    if (entry.reason)
        lines.push(`**Reason:** ${escapeText(entry.reason, 300)}`);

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
        .map(formatChange)
        .filter(Boolean);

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
