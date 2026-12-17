import { isDatabaseConfigured, query } from './postgres.js';

export { isDatabaseConfigured };

let schemaPromise;

export function ensureSchema() {
    if (!schemaPromise) {
        schemaPromise = query(`
            CREATE TABLE IF NOT EXISTS message_logs (
                guild_id TEXT PRIMARY KEY,
                channel_id TEXT NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `)
            .then(() => query(`
                CREATE TABLE IF NOT EXISTS server_logs (
                    guild_id TEXT PRIMARY KEY,
                    channel_id TEXT NOT NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `))
            .catch(error => {
                schemaPromise = undefined;
                throw error;
            });
    }

    return schemaPromise;
}

export async function getMessageLogChannel(guildId) {
    await ensureSchema();

    const { rows } = await query(`
        SELECT channel_id
        FROM message_logs
        WHERE guild_id = $1
    `, [guildId]);

    return rows[0]?.channel_id ?? null;
}

export async function setMessageLogChannel(guildId, channelId) {
    await ensureSchema();

    await query(`
        INSERT INTO message_logs (guild_id, channel_id)
        VALUES ($1, $2)
        ON CONFLICT (guild_id) DO UPDATE
        SET channel_id = EXCLUDED.channel_id,
            updated_at = NOW()
    `, [guildId, channelId]);

    return channelId;
}

export async function getServerLogChannel(guildId) {
    await ensureSchema();

    const { rows } = await query(`
        SELECT channel_id
        FROM server_logs
        WHERE guild_id = $1
    `, [guildId]);

    return rows[0]?.channel_id ?? null;
}

export async function setServerLogChannel(guildId, channelId) {
    await ensureSchema();

    await query(`
        INSERT INTO server_logs (guild_id, channel_id)
        VALUES ($1, $2)
        ON CONFLICT (guild_id) DO UPDATE
        SET channel_id = EXCLUDED.channel_id,
            updated_at = NOW()
    `, [guildId, channelId]);

    return channelId;
}
