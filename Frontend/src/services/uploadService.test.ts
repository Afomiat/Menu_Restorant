import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadImageToCloudinary } from './uploadService';
import { API_ORIGIN, ApiError, apiClient } from './apiClient';

describe('uploadImageToCloudinary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the permanent Supabase Storage URL directly from /admin/uploads', async () => {
    const supabaseUrl = 'https://proj.supabase.co/storage/v1/object/public/menu-images/azai/tenants/demo-pro/branding/logo.png';
    const postFormSpy = vi.spyOn(apiClient, 'postForm').mockResolvedValue({
      data: { url: supabaseUrl, storage: 'supabase' },
    });
    const postSpy = vi.spyOn(apiClient, 'post');

    const file = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
    const result = await uploadImageToCloudinary(file, 'branding');

    expect(postFormSpy).toHaveBeenCalledTimes(1);
    expect(postFormSpy.mock.calls[0][0]).toBe('/admin/uploads');
    expect(postSpy).not.toHaveBeenCalled();
    expect(result).toBe(supabaseUrl);
  });

  it('resolves relative local /uploads paths against API_ORIGIN in development', async () => {
    vi.spyOn(apiClient, 'postForm').mockResolvedValue({
      data: { url: '/uploads/azai/tenants/demo-pro/branding/abc.png', storage: 'local' },
    });

    const file = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
    const result = await uploadImageToCloudinary(file, 'branding');

    expect(result).toBe(`${API_ORIGIN}/uploads/azai/tenants/demo-pro/branding/abc.png`);
  });

  it('rethrows validation or auth errors from /admin/uploads without hitting Cloudinary', async () => {
    vi.spyOn(apiClient, 'postForm').mockRejectedValue(new ApiError(400, 'unsupported image format'));
    const postSpy = vi.spyOn(apiClient, 'post');

    const file = new File([new Uint8Array([1, 2, 3])], 'bad.txt', { type: 'text/plain' });
    await expect(uploadImageToCloudinary(file, 'branding')).rejects.toThrow('unsupported image format');
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('falls back to legacy /admin/uploads/cloudinary-sign when Supabase storage is unconfigured', async () => {
    vi.spyOn(apiClient, 'postForm').mockRejectedValue(
      new ApiError(400, 'supabase storage credentials are not configured on the server'),
    );
    const postSpy = vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError(400, 'cloudinary storage credentials are not configured on the server'),
    );

    const file = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
    await expect(uploadImageToCloudinary(file, 'branding')).rejects.toThrow(
      'cloudinary storage credentials are not configured on the server',
    );
    expect(postSpy).toHaveBeenCalledWith('/admin/uploads/cloudinary-sign', { folder: 'branding' });
  });
});
