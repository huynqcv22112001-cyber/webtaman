import { useEffect, useState } from 'react';
import { adminApi, adminQueryKeys, ApiError, invalidateQueryKey } from '@/shared/api';
import { Button, CloseIcon, FormField } from '@/shared/components';
import type { StorefrontContentDocument } from '@/shared/types';
import type { ComboFeedbackMessage } from '../utils/comboHelpers';
import styles from '../pages/CombosAdminPage.module.css';

export interface ComboSectionHeadingModalProps {
  open: boolean;
  cmsDoc: StorefrontContentDocument;
  visibleCombosCount: number;
  onClose: () => void;
  onSaved: (updatedDoc: StorefrontContentDocument, feedback: ComboFeedbackMessage) => void;
  onError: (feedback: ComboFeedbackMessage) => void;
}

export function ComboSectionHeadingModal({
  open,
  cmsDoc,
  visibleCombosCount,
  onClose,
  onSaved,
  onError,
}: ComboSectionHeadingModalProps) {
  const [titleDraft, setTitleDraft] = useState<string>(
    cmsDoc.home.comboSection.titleTemplate,
  );
  const [subtitleDraft, setSubtitleDraft] = useState<string>(
    cmsDoc.home.comboSection.subtitle,
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setTitleDraft(cmsDoc.home.comboSection.titleTemplate);
      setSubtitleDraft(cmsDoc.home.comboSection.subtitle);
    }
  }, [cmsDoc.home.comboSection.subtitle, cmsDoc.home.comboSection.titleTemplate, open]);

  if (!open) {
    return null;
  }

  async function handleSave() {
    setIsSaving(true);
    try {
      const latestDoc = await adminApi
        .getStorefrontContent()
        .then((r) => r.content)
        .catch(() => cmsDoc);
      const nextDoc: StorefrontContentDocument = {
        ...latestDoc,
        home: {
          ...latestDoc.home,
          comboSection: {
            titleTemplate: titleDraft.trim() || '{count} combo theo nhu cầu',
            subtitle: subtitleDraft.trim(),
          },
        },
      };
      const saved = await adminApi.updateStorefrontContent(nextDoc);
      invalidateQueryKey(adminQueryKeys.storefrontContent());
      onSaved(saved.content, {
        tone: 'success',
        title: 'Đã cập nhật tiêu đề mục Combo trên trang chủ',
        detail: `Trang chủ sẽ hiển thị tiêu đề “${saved.content.home.comboSection.titleTemplate.replace(/\{count\}/g, String(visibleCombosCount || 5))}”.`,
      });
      onClose();
    } catch (error: unknown) {
      onError({
        tone: 'danger',
        title: 'Không thể lưu tiêu đề mục Combo',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối hệ thống.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="combo-section-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className={styles.modalCard}>
        <div className={styles.modalHeader}>
          <h2 id="combo-section-modal-title" className={styles.modalTitle}>
            Tiêu đề mục Combo trên trang chủ
          </h2>
          <button
            type="button"
            className={styles.reorderBtn}
            onClick={onClose}
            aria-label="Đóng"
          >
            <CloseIcon size={15} />
          </button>
        </div>

        <div className={styles.modalBody}>
          <FormField
            id="combo-section-title"
            label="Tiêu đề hiển thị"
            hint="Giữ {count} để tự điền số lượng gói đang mở bán (VD: {count} combo theo nhu cầu)."
          >
            <input
              id="combo-section-title"
              type="text"
              className="admin-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              disabled={isSaving}
            />
          </FormField>

          <FormField id="combo-section-subtitle" label="Mô tả ngắn dưới tiêu đề">
            <textarea
              id="combo-section-subtitle"
              className="admin-textarea"
              rows={2}
              value={subtitleDraft}
              onChange={(e) => setSubtitleDraft(e.target.value)}
              disabled={isSaving}
            />
          </FormField>
        </div>

        <div className={styles.modalFooter}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isSaving}
            onClick={onClose}
          >
            Hủy
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            isLoading={isSaving}
            onClick={() => void handleSave()}
          >
            Lưu tiêu đề
          </Button>
        </div>
      </div>
    </div>
  );
}
