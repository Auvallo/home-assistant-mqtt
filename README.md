# Auvallo Home Assistant MQTT adapter

Run `npm test` or `node --test bridge.test.mjs` from the repository root with Node.js 24. The tests use in-memory MQTT messages. No broker, Home Assistant instance or audio device is involved.

[bridge.mjs](bridge.mjs) maps Site-scoped Room controls to [Home Assistant MQTT discovery](https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery). The example Sites (`lab` and `other`) have a Kitchen and Patio. A controller-created Site can also use `site-` followed by 16 lowercase hexadecimal digits. This is a message adapter for a controller. It does not connect to a broker or install a Home Assistant integration.

```js
import { discovery, command } from './bridge.mjs';

const [volume] = discovery('lab', 'kitchen', 40);
const { command_topic } = JSON.parse(volume.payload);
console.log(command('lab', command_topic, '35'));
// { room: 'kitchen', action: 'level', value: 35 }
```

1. `discovery('lab', 'kitchen', 40)` returns retained JSON configuration messages for an [MQTT Number](https://www.home-assistant.io/integrations/number.mqtt/) with a 0–40% range and an [MQTT Switch](https://www.home-assistant.io/integrations/switch.mqtt/) for the local Source. Use 85 for Patio. The entities send unretained commands and wait for state updates.
2. `command('lab', 'auvallo/lab/kitchen/level/set', '39.0')` yields `{ room: 'kitchen', action: 'level', value: 39 }`. The sibling `playback/set` accepts `PLAY` or `STOP`. Supply the trusted Site separately from the incoming topic. Malformed or cross-Site requests throw. The parser accepts whole levels from 0 to 100. The control plane must enforce the Room cap, permissions, current lease and retry handling.
3. Pass the same Site's confirmed simulator snapshot to `state('lab', 'kitchen', snapshot)`. It returns retained level, playback and availability messages in that order. A Room shows playback only while routed to the playing Source. Losing the link or the owner marks the Room offline.

All outbound messages use `{ topic, payload, retain }` with string payloads. The adapter never publishes a requested value as confirmation. A live deployment would also need transport authentication, protection against replay and a broker will to clear stale availability after an abrupt disconnect.

## License

[Apache License 2.0](LICENSE). See the [license text](https://www.apache.org/licenses/LICENSE-2.0) for the terms.
