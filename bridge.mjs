function base(site, room) {
  if (typeof site !== 'string' || (!['lab', 'other'].includes(site) && !/^site-[0-9a-f]{16}$/.test(site)) || !['kitchen', 'patio'].includes(room)) {
    throw new Error('Unknown Site or Room');
  }
  return `auvallo/${site}/${room}`;
}

function retained(topic, payload) {
  return { topic, payload, retain: true };
}

function validLevel(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}

export function discovery(site, room, limit) {
  const root = base(site, room);
  if (!validLevel(limit)) throw new Error('Invalid Room limit');

  function entity(type, field, options) {
    const id = `auvallo_${site}_${room}_${field}`;
    return retained(`homeassistant/${type}/${id}/config`, JSON.stringify({
      unique_id: id,
      name: `Auvallo ${site} ${room} ${field}`,
      availability_topic: `${root}/availability`,
      command_topic: `${root}/${field}/set`,
      state_topic: `${root}/${field}/state`,
      optimistic: false,
      retain: false,
      ...options,
    }));
  }

  return [
    entity('number', 'level', { min: 0, max: limit, step: 1, unit_of_measurement: '%' }),
    entity('switch', 'playback', { payload_on: 'PLAY', payload_off: 'STOP' }),
  ];
}

export function command(site, topic, payload) {
  const room = topic.split('/')[2];
  const root = base(site, room);
  if (topic === `${root}/level/set` && typeof payload === 'string' && /^(0|[1-9]\d?|100)(?:\.0+)?$/.test(payload)) {
    return { room, action: 'level', value: Number(payload) };
  }
  if (topic === `${root}/playback/set` && (payload === 'PLAY' || payload === 'STOP')) {
    return { room, action: payload.toLowerCase() };
  }
  throw new Error('Invalid MQTT command');
}

export function state(site, room, snapshot) {
  const root = base(site, room);
  const { level, source } = snapshot[room];
  const { playing, link, owner } = snapshot;
  if (!validLevel(level) || ![null, 'local-1'].includes(source) || typeof playing !== 'boolean'
      || !['online', 'offline'].includes(link) || ![null, 'agent-a', 'agent-b'].includes(owner)) {
    throw new Error('Invalid Room snapshot');
  }
  return [
    retained(`${root}/level/state`, String(level)),
    retained(`${root}/playback/state`, playing && source ? 'PLAY' : 'STOP'),
    retained(`${root}/availability`, link === 'online' && owner ? 'online' : 'offline'),
  ];
}
