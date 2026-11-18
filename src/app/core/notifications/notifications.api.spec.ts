import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { parseNotifications, type NotificationDto } from './notifications.api';

const dto = (id: string): NotificationDto => ({
  id,
  title: 'Planning validé',
  message: 'Message',
  tone: 'success',
  createdAt: '2026-11-18T09:00:00Z',
  read: false,
});
const frame = (id: string) => `event:notification\ndata:${JSON.stringify(dto(id))}\n\n`;

describe('parseNotifications', () => {
  function run() {
    const source = new Subject<string>();
    const received: string[] = [];
    source.pipe(parseNotifications()).subscribe((n) => received.push(n.id));
    return { source, received };
  }

  it('lit les trames au fil du texte cumulé, sans relire les anciennes', () => {
    const { source, received } = run();
    source.next(':connecte\n\n');
    source.next(`:connecte\n\n${frame('a')}`);
    source.next(`:connecte\n\n${frame('a')}${frame('b')}`);
    expect(received).toEqual(['a', 'b']);
  });

  it('attend qu’une trame soit complète', () => {
    const { source, received } = run();
    const text = frame('a');
    source.next(text.slice(0, 30));
    expect(received).toEqual([]);
    source.next(text);
    expect(received).toEqual(['a']);
  });

  it('ignore les battements de cœur, les autres événements et les données illisibles', () => {
    const { source, received } = run();
    source.next(
      `:battement\n\nevent:autre\ndata:{}\n\nevent:notification\ndata:pas-du-json\n\n${frame('c')}`,
    );
    expect(received).toEqual(['c']);
  });

  it('accepte les fins de ligne CRLF', () => {
    const { source, received } = run();
    source.next(frame('d').replace(/\n/g, '\r\n'));
    expect(received).toEqual(['d']);
  });
});
