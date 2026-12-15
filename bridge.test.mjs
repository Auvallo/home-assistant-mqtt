import assert from 'node:assert/strict';
import test from 'node:test';
import { command, discovery, state } from './bridge.mjs';

const snapshot = {
  kitchen: { level: 35, source: 'local-1', mute: false },
  patio: { level: 30, source: null, mute: false },
  playing: true, link: 'online', owner: 'agent-a', epoch: 7,
};

test('each Site and Room has distinct discovery, command and confirmed state topics', () => {
  const topics = new Set();
  for (const site of ['lab', 'other']) {
    for (const [room, limit] of [['kitchen', 40], ['patio', 85]]) {
      const configs = discovery(site, room, limit);
      const messages = state(site, room, snapshot);
      const [level, playback] = configs.map(({ payload }) => JSON.parse(payload));
      assert.deepEqual([level.min, level.max, level.step], [0, limit, 1]);
      for (const [index, type] of ['number', 'switch'].entries()) {
        const entity = [level, playback][index];
        assert.equal(configs[index].topic, `homeassistant/${type}/${entity.unique_id}/config`);
        assert.equal(entity.state_topic, messages[index].topic);
        assert.equal(entity.availability_topic, messages[2].topic);
        assert.equal(entity.optimistic, false);
        assert.equal(entity.retain, false);
        topics.add(entity.command_topic);
      }
      for (const message of [...configs, ...messages]) {
        assert.equal(message.retain, true);
        topics.add(message.topic);
      }
      assert.equal(messages[1].payload, room === 'kitchen' ? playback.payload_on : playback.payload_off);
      assert.equal(messages[2].payload, 'online');
      assert.deepEqual(command(site, playback.command_topic, playback.payload_on), { room, action: 'play' });
      assert.deepEqual(command(site, playback.command_topic, playback.payload_off), { room, action: 'stop' });
    }
  }
  assert.equal(topics.size, 4 * 7);
});

test('requests and retries leave reported level unchanged until confirmed', () => {
  const topic = 'auvallo/lab/kitchen/level/set';
  const before = state('lab', 'kitchen', snapshot);
  assert.equal(before[0].payload, '35');
  for (const payload of ['39.0', '39']) {
    assert.deepEqual(command('lab', topic, payload), { room: 'kitchen', action: 'level', value: 39 });
    assert.deepEqual(state('lab', 'kitchen', snapshot), before);
  }
  const confirmed = { ...snapshot, kitchen: { ...snapshot.kitchen, level: 39 } };
  assert.equal(state('lab', 'kitchen', confirmed)[0].payload, '39');
  assert.equal(state('lab', 'patio', confirmed)[0].payload, '30');
});

test('offline or unowned Site reports unavailable', () => {
  for (const change of [{ link: 'offline' }, { owner: null }]) {
    assert.equal(state('lab', 'kitchen', { ...snapshot, ...change })[2].payload, 'offline');
  }
});

test('new Sites use their own discovery and command namespace', () => {
  const site = 'site-a8285d749ecfa751';
  const [level] = discovery(site, 'kitchen', 40);
  const {command_topic, state_topic} = JSON.parse(level.payload);
  assert.deepEqual(command(site,command_topic,'31'), {room:'kitchen',action:'level',value:31});
  assert.equal(state(site,'kitchen',snapshot)[0].topic,state_topic);
  assert.throws(()=>command('lab',command_topic,'31'));
  assert.throws(()=>discovery('site-bad/#','kitchen',40));
});

test('reject malformed messages, cross-Site commands and unknown inputs', () => {
  const topic = 'auvallo/lab/kitchen/level/set';
  for (const payload of ['', ' ', '-1', '101', '35.1', '1e1', '15%', '35\n', 'STOP', 35, null]) {
    assert.throws(() => command('lab', topic, payload));
  }
  assert.throws(() => command('other', topic, '35'));
  assert.throws(() => command('lab', topic + '/extra', '35'));
  assert.throws(() => command('lab', 'auvallo/lab/+/level/set', '35'));
  assert.throws(() => command('lab', 'auvallo/lab/patio/playback/set', 'ON'));
  assert.throws(() => discovery('unknown', 'patio', 50));
  assert.throws(() => discovery('lab', 'kitchen', 101));
  assert.throws(() => state('lab', 'kitchen', { ...snapshot, owner: 'unknown' }));
  assert.throws(() => state('lab', 'kitchen', { ...snapshot, kitchen: { ...snapshot.kitchen, level: -1 } }));
});
