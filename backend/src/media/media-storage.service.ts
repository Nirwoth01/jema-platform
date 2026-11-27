import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { env } from '../config/env.js';

export type ListingImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const extensions: Record<ListingImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class MediaStorageService {
  private readonly rootPath = resolve(process.cwd(), env.MEDIA_STORAGE_PATH);

  extensionFor(mimeType: ListingImageMime): string {
    return extensions[mimeType];
  }

  async save(storageKey: string, content: Buffer): Promise<void> {
    const target = this.resolveKey(storageKey);
    await mkdir(this.rootPath, { recursive: true });
    await writeFile(target, content, { flag: 'wx' });
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveKey(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    try {
      await rm(this.resolveKey(storageKey));
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return;
      throw error;
    }
  }

  private resolveKey(storageKey: string): string {
    if (!/^[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(storageKey)) {
      throw new Error('Clé de stockage média invalide.');
    }
    return resolve(this.rootPath, storageKey);
  }
}
