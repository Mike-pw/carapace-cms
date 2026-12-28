// The sample picture of the page that shows every block. Dev only.
import { blockPicture } from '../dist/block-page.js';

export const prerender = true;
export const GET = () => new Response(blockPicture, { headers: { 'Content-Type': 'image/svg+xml' } });
