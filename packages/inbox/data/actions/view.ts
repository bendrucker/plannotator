/**
 * Prototype (views): a message's view blocks in the window. A send becomes the person's reply to that message
 * (its files uploaded first, as the reply box's), and the agent's live data arrives over the message's stream.
 */
import type { HtmlEmbedView } from '@plannotator/ui/components/html-embed/HtmlEmbedBlock';
import { inboxApi, uploadFile } from '../../api';
import { inboxUrl } from '../../inboxUrl';

/** Builds the reply from the person's text and the view's data as JSON. */
export function viewReplyWords(text: string, data: unknown): string {
  const parts = ['Sent from the view in your message.'];
  if (text.trim()) parts.push(text.trim());
  if (data !== null && data !== undefined) parts.push('```json\n' + JSON.stringify(data, null, 2) + '\n```');
  return parts.join('\n\n');
}

export function inboxViewHost(messageId: string): HtmlEmbedView {
  return {
    async send({ text, data, files }) {
      const uploads = await Promise.all(files.map((file) => uploadFile(file)));
      await inboxApi.reply(messageId, {
        idempotency_key: crypto.randomUUID(),
        words: viewReplyWords(text, data),
        questions: [],
        ...(uploads.length > 0 ? { uploads: uploads.map((upload) => upload.upload_id) } : {}),
      });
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
