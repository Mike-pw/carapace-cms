import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { describeImage, mimeTypeForImageFormat, mimeTypeForFilename } from './describe-image.ts';

function anthropicResponse(text: string, status = 200): Response {
  return new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status });
}

describe('describeImage — response parsing (mocked fetch, never hits the real API)', () => {
  afterEach(() => mock.restoreAll());

  const bytes = new Uint8Array([1, 2, 3, 4]);

  it('parses a clean JSON object response', async () => {
    mock.method(globalThis, 'fetch', async () =>
      anthropicResponse('{"description":"A red bicycle leaning on a brick wall.","altText":"Red bicycle against a brick wall"}'),
    );
    const result = await describeImage(bytes, 'image/png', 'sk-ant-key');
    assert.deepEqual(result, {
      description: 'A red bicycle leaning on a brick wall.',
      altText: 'Red bicycle against a brick wall',
    });
  });

  it('parses JSON wrapped in a ```json fence', async () => {
    mock.method(globalThis, 'fetch', async () =>
      anthropicResponse('```json\n{"description":"A cat.","altText":"A sleeping cat"}\n```'),
    );
    const result = await describeImage(bytes, 'image/jpeg', 'k');
    assert.deepEqual(result, { description: 'A cat.', altText: 'A sleeping cat' });
  });

  it('parses JSON preceded by prose (first-brace scan)', async () => {
    mock.method(globalThis, 'fetch', async () =>
      anthropicResponse('Here is the JSON:\n{"description":"A sunset over the sea.","altText":"Ocean sunset"}'),
    );
    const result = await describeImage(bytes, 'image/webp', 'k');
    assert.deepEqual(result, { description: 'A sunset over the sea.', altText: 'Ocean sunset' });
  });

  it('returns null on a non-OK HTTP response (bad key / rate limit), does not throw', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('unauthorized', { status: 401 }));
    assert.equal(await describeImage(bytes, 'image/png', 'bad'), null);
  });

  it('returns null when the model text is not JSON at all', async () => {
    mock.method(globalThis, 'fetch', async () => anthropicResponse('I cannot describe this image.'));
    assert.equal(await describeImage(bytes, 'image/png', 'k'), null);
  });

  it('returns null when the JSON is missing a field or a field is not a string', async () => {
    mock.method(globalThis, 'fetch', async () => anthropicResponse('{"description":"only this one"}'));
    assert.equal(await describeImage(bytes, 'image/png', 'k'), null);
    mock.restoreAll();
    mock.method(globalThis, 'fetch', async () => anthropicResponse('{"description":"x","altText":123}'));
    assert.equal(await describeImage(bytes, 'image/png', 'k'), null);
  });

  it('returns null when a field is present but blank', async () => {
    mock.method(globalThis, 'fetch', async () => anthropicResponse('{"description":"   ","altText":"a"}'));
    assert.equal(await describeImage(bytes, 'image/png', 'k'), null);
  });

  it('lets a genuine network failure propagate (caller catches it)', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('network down');
    });
    await assert.rejects(describeImage(bytes, 'image/png', 'k'), /network down/);
  });

  it('sends the pinned model, auth header, and a base64 vision block', async () => {
    let capturedUrl: string | undefined;
    let capturedHeaders: Record<string, string> | undefined;
    let capturedBody: string | undefined;
    mock.method(globalThis, 'fetch', async (...args: unknown[]) => {
      capturedUrl = args[0] as string;
      const init = args[1] as RequestInit;
      capturedHeaders = init.headers as Record<string, string>;
      capturedBody = init.body as string;
      return anthropicResponse('{"description":"d","altText":"a"}');
    });
    await describeImage(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg', 'sk-ant-secret');
    assert.equal(capturedUrl, 'https://api.anthropic.com/v1/messages');
    const headers = capturedHeaders!;
    assert.equal(headers['x-api-key'], 'sk-ant-secret');
    assert.equal(headers['anthropic-version'], '2023-06-01');
    const body = JSON.parse(capturedBody!);
    assert.equal(body.model, 'claude-haiku-4-5-20251001');
    const imageBlock = body.messages[0].content.find((b: { type: string }) => b.type === 'image');
    assert.equal(imageBlock.source.type, 'base64');
    assert.equal(imageBlock.source.media_type, 'image/jpeg');
    // Base64 of [0xff,0xd8,0xff] is "/9j/".
    assert.equal(imageBlock.source.data, '/9j/');
  });
});

describe('mime helpers', () => {
  it('maps sniffed formats to media types', () => {
    assert.equal(mimeTypeForImageFormat('png'), 'image/png');
    assert.equal(mimeTypeForImageFormat('jpeg'), 'image/jpeg');
    assert.equal(mimeTypeForImageFormat('webp'), 'image/webp');
  });

  it('maps filenames to media types (jpg and jpeg both jpeg)', () => {
    assert.equal(mimeTypeForFilename('a.png'), 'image/png');
    assert.equal(mimeTypeForFilename('a.webp'), 'image/webp');
    assert.equal(mimeTypeForFilename('a.jpg'), 'image/jpeg');
    assert.equal(mimeTypeForFilename('a.jpeg'), 'image/jpeg');
  });
});
