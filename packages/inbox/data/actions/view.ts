/**
 * Prototype (views): a message's view blocks in the window. A send becomes a view reply to that message, with its
 * files uploaded first as the reply box's are and its data in `view_send`. The agent's live data arrives over the message's stream.
 */
import type { HtmlEmbedView } from '@plannotator/ui/components/html-embed/HtmlEmbedBlock';
import { inboxApi, uploadFile } from '../../api';
import { inboxUrl } from '../../inboxUrl';

export function inboxViewHost(messageId: string): HtmlEmbedView {
  return {
    async send({ text, data, files }) {
      const uploads = await Promise.all(files.map((file) => uploadFile(file)));
      const result = await inboxApi.reply(messageId, {
        idempotency_key: crypto.randomUUID(),
        words: text,
        questions: [],
        view_send: { data },
        ...(uploads.length > 0 ? { uploads: uploads.map((upload) => upload.upload_id) } : {}),
      });
      const reply = result.reply;
      return { id: reply && typeof reply === 'object' && 'id' in reply && typeof reply.id === 'string' ? reply.id : null };
    },
    subscribe(onData) {
      const source = new EventSource(inboxUrl(`/messages/${messageId}/view-data`));
      source.addEventListener('data', (event) => {
        try {
          onData(JSON.parse((event as MessageEvent<string>).data));
        } catch {}
      });
      return () => source.close();
    },
  };
}
