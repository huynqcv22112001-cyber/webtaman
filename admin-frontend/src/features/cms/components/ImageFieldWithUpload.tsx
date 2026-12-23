import { useRef, useState, type ChangeEvent } from 'react';
import { adminApi, ApiError } from '@/shared/api';
import { Button, UploadIcon } from '@/shared/components';
import styles from '../styles/CmsAdmin.module.css';

export interface ImageFieldWithUploadProps {
  id: string;
  value: string;
  onChange: (nextUrl: string) => void;
  folder: 'cms' | 'guides' | 'reviews' | 'wholesale' | 'showcase' | 'products';
  placeholder?: string;
  disabled?: boolean;
  isPreviewMode?: boolean;
}

export function ImageFieldWithUpload({
  id,
  value,
  onChange,
  folder,
  placeholder = '/images/home/... hoặc tải ảnh lên',
  disabled = false,
  isPreviewMode = false,
}: ImageFieldWithUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imgBroken, setImgBroken] = useState(false);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setIsUploading(true);
    try {
      const result = await adminApi.uploadMedia(file, folder);
      setImgBroken(false);
      onChange(result.imageUrl);
    } catch (error: unknown) {
      setUploadError(
        error instanceof ApiError
          ? error.message
          : 'Không thể tải ảnh lên Store.Admin.Api.',
      );
    } finally {
      setIsUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  return (
    <div className={styles.imageFieldWrap}>
      <div className={styles.imagePreviewBox}>
        {value && !imgBroken ? (
          <img
            src={value}
            alt="Xem trước"
            onError={() => setImgBroken(true)}
          />
        ) : (
          <span>Chưa có ảnh</span>
        )}
      </div>
      <div className={styles.imageFieldInputs}>
        <input
          id={id}
          type="text"
          className="admin-input mono"
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            setImgBroken(false);
            onChange(e.target.value);
          }}
          disabled={disabled || isUploading}
        />
        <div className={styles.imageUploadBar}>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            style={{ display: 'none' }}
            onChange={(e) => void handleFileSelect(e)}
            disabled={disabled || isUploading || isPreviewMode}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<UploadIcon size={14} />}
            isLoading={isUploading}
            disabled={disabled || isPreviewMode}
            onClick={() => inputRef.current?.click()}
          >
            Tải ảnh mới
          </Button>
          {isPreviewMode ? (
            <span style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)' }}>
              Hãy tải lại dữ liệu từ máy chủ trước khi thêm ảnh.
            </span>
          ) : null}
        </div>
        {uploadError ? <span className={styles.imageError}>{uploadError}</span> : null}
      </div>
    </div>
  );
}
