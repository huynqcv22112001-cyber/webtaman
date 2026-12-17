import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, adminQueryKeys, ApiError, invalidateQueryKey } from '@/shared/api';
import {
  Alert,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  ExternalLinkIcon,
  FormField,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type { AdminInfoPageDto, InfoPageSectionData, UpsertInfoPageRequest } from '@/shared/types';
import { PREVIEW_INFO_PAGES } from '../data/defaultCmsData';
import styles from '../styles/CmsAdmin.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

function createEmptyInfoPage(nextSortOrder: number): UpsertInfoPageRequest {
  return {
    slug: '',
    navLabel: '',
    title: '',
    eyebrow: 'Hướng dẫn',
    lead: '',
    approvalNotice: null,
    sections: [
      {
        id: 'muc-1',
        heading: 'Nội dung hướng dẫn chính',
        summary: '',
        outlinePoints: [''],
        pendingMerchantCopy: false,
        badgeLabel: null,
      },
    ],
    sortOrder: nextSortOrder,
    isPublished: true,
  };
}

function toDraft(page: AdminInfoPageDto): UpsertInfoPageRequest {
  return {
    slug: page.slug,
    navLabel: page.navLabel,
    title: page.title,
    eyebrow: page.eyebrow,
    lead: page.lead,
    approvalNotice: page.approvalNotice,
    sections: page.sections.map((s) => ({
      ...s,
      outlinePoints: [...s.outlinePoints],
    })),
    sortOrder: page.sortOrder,
    isPublished: page.isPublished,
  };
}

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const next = index + delta;
  if (next < 0 || next >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

export function InfoPagesAdminPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const [pages, setPages] = useState<AdminInfoPageDto[]>(PREVIEW_INFO_PAGES);
  const [selectedId, setSelectedId] = useState<string | '__new__'>(
    PREVIEW_INFO_PAGES[0]?.id ?? '__new__',
  );
  const [draft, setDraft] = useState<UpsertInfoPageRequest>(() =>
    PREVIEW_INFO_PAGES[0] ? toDraft(PREVIEW_INFO_PAGES[0]) : createEmptyInfoPage(10),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!isPreviewAuth);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(isPreviewAuth);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  const loadPages = useCallback(async () => {
    if (isPreviewAuth) {
      setPages(PREVIEW_INFO_PAGES);
      setIsUsingPreview(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setFeedback(null);
    try {
      const res = await adminApi.listInfoPages();
      const sorted = [...res.items].sort((a, b) => a.sortOrder - b.sortOrder);
      setPages(sorted);
      setIsUsingPreview(false);
      if (sorted.length > 0) {
        setSelectedId((prev) => {
          const found = sorted.find((p) => p.id === prev);
          const target = found ?? sorted[0];
          setDraft(toDraft(target));
          return target.id;
        });
      } else {
        setSelectedId('__new__');
        setDraft(createEmptyInfoPage(1));
      }
    } catch (error: unknown) {
      setPages(PREVIEW_INFO_PAGES);
      setIsUsingPreview(true);
      setFeedback({
        tone: 'info',
        title: 'Đang hiển thị danh sách khung',
        detail:
          error instanceof ApiError
            ? `API phản hồi HTTP ${error.status || 'OFFLINE'}. Đăng nhập để quản lý trang thông tin.`
            : 'Chưa kết nối Store.Admin.Api.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [isPreviewAuth]);

  useEffect(() => {
    void loadPages();
  }, [loadPages]);

  function handleSelectPage(page: AdminInfoPageDto) {
    setFeedback(null);
    setSelectedId(page.id);
    setDraft(toDraft(page));
  }

  function handleStartCreate() {
    setFeedback(null);
    const maxSort = pages.reduce((max, p) => Math.max(max, p.sortOrder), 0);
    setSelectedId('__new__');
    setDraft(createEmptyInfoPage(maxSort + 1));
  }

  function updateSection(idx: number, updater: (section: InfoPageSectionData) => InfoPageSectionData) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? updater(s) : s)),
    }));
  }

  async function handleSave() {
    if (isUsingPreview) {
      setFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị',
        detail: 'Hãy đăng nhập API để tạo hoặc sửa trang thông tin/hướng dẫn.',
      });
      return;
    }

    if (!draft.slug.trim() || !draft.navLabel.trim() || !draft.title.trim()) {
      setFeedback({
        tone: 'danger',
        title: 'Thiếu trường bắt buộc',
        detail: 'Vui lòng nhập đầy đủ Slug đường dẫn, Tên menu và Tiêu đề trang.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const payload: UpsertInfoPageRequest = {
        ...draft,
        slug: draft.slug.trim().toLowerCase(),
        approvalNotice: draft.approvalNotice?.trim() ? draft.approvalNotice.trim() : null,
        sections: draft.sections
          .filter((s) => s.heading.trim().length > 0)
          .map((s, idx) => ({
            ...s,
            id: s.id.trim() || `muc-${idx + 1}`,
            outlinePoints: s.outlinePoints.filter((p) => p.trim().length > 0),
          })),
      };

      const saved =
        selectedId === '__new__'
          ? await adminApi.createInfoPage(payload)
          : await adminApi.updateInfoPage(selectedId, payload);

      setPages((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        const next = exists
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [...prev, saved];
        return next.sort((a, b) => a.sortOrder - b.sortOrder);
      });
      setSelectedId(saved.id);
      setDraft(toDraft(saved));
      invalidateQueryKey(adminQueryKeys.infoPages());
      setFeedback({
        tone: 'success',
        title: selectedId === '__new__' ? 'Đã tạo trang thông tin mới' : 'Đã lưu thay đổi trang',
        detail: `Trang /thong-tin/${saved.slug} đã được cập nhật ngay trên cửa hàng (:5173).`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu trang thông tin',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối Store.Admin.Api.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (selectedId === '__new__' || isUsingPreview) return;
    const confirmed = window.confirm(
      `Xác nhận xóa trang "/thong-tin/${draft.slug}"? Thao tác này không thể hoàn tác.`,
    );
    if (!confirmed) return;

    setIsDeleting(true);
    setFeedback(null);
    try {
      await adminApi.deleteInfoPage(selectedId);
      const remaining = pages.filter((p) => p.id !== selectedId);
      setPages(remaining);
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
        setDraft(toDraft(remaining[0]));
      } else {
        setSelectedId('__new__');
        setDraft(createEmptyInfoPage(1));
      }
      invalidateQueryKey(adminQueryKeys.infoPages());
      setFeedback({
        tone: 'success',
        title: 'Đã xóa trang thông tin',
        detail: 'Trang đã được gỡ khỏi cửa hàng.',
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể xóa trang',
        detail: error instanceof ApiError ? error.message : 'Lỗi khi xóa trang.',
      });
    } finally {
      setIsDeleting(false);
    }
  }

  const previewUrl = draft.slug.trim()
    ? `${STOREFRONT_URL}/thong-tin/${encodeURIComponent(draft.slug.trim())}`
    : `${STOREFRONT_URL}/thong-tin/gioi-thieu`;

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Trang hướng dẫn & Chính sách · /thong-tin/:slug"
        title="Quản trị Hướng dẫn & Trang thông tin"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {pages.length} trang thông tin
          </Badge>
        }
        subtitle="Thêm mới và chỉnh sửa toàn bộ các trang hướng dẫn chọn cỡ, cách sử dụng, bảo quản, giới thiệu, đánh giá, giao hàng, đổi trả, bảo mật, điều khoản và liên hệ."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              isLoading={isLoading}
              onClick={() => void loadPages()}
            >
              Tải lại
            </Button>
            <Button
              variant="primary"
              size="md"
              leftIcon={<PlusIcon size={15} />}
              onClick={handleStartCreate}
            >
              Thêm trang mới
            </Button>
          </>
        }
      />

      {feedback && (
        <Alert
          tone={feedback.tone}
          title={feedback.title}
          description={feedback.detail}
          action={
            isUsingPreview ? (
              <Link to="/dang-nhap">
                <Button variant="secondary" size="sm">
                  Đăng nhập
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      <div className={styles.splitLayout}>
        {/* Left Navigation List */}
        <Panel title="Danh sách trang" subtitle="Chọn một trang để sửa nội dung & các mục.">
          <div className={styles.pageList}>
            {pages.map((p) => {
              const active = selectedId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`${styles.pageListItem} ${active ? styles.pageListItemActive : ''}`}
                  onClick={() => handleSelectPage(p)}
                >
                  <div className={styles.pageListTop}>
                    <span className={styles.pageListName}>{p.navLabel}</span>
                    <Badge tone={p.isPublished ? 'success' : 'neutral'}>
                      {p.isPublished ? 'Công bố' : 'Ẩn'}
                    </Badge>
                  </div>
                  <span className={`mono ${styles.pageListSlug}`}>
                    /thong-tin/{p.slug} · #{p.sortOrder}
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        {/* Right Editor */}
        <div className={styles.stack}>
          <Panel
            title={
              selectedId === '__new__'
                ? 'Tạo trang hướng dẫn / thông tin mới'
                : `Chỉnh sửa: ${draft.navLabel || draft.slug}`
            }
            actions={
              <div className={styles.inlineRow}>
                {selectedId !== '__new__' && (
                  <a href={previewUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="secondary" size="sm" rightIcon={<ExternalLinkIcon size={13} />}>
                      Xem trên cửa hàng
                    </Button>
                  </a>
                )}
                {selectedId !== '__new__' && !isUsingPreview && (
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<TrashIcon size={14} />}
                    isLoading={isDeleting}
                    onClick={() => void handleDelete()}
                  >
                    Xóa trang
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={isSaving}
                  onClick={() => void handleSave()}
                >
                  {selectedId === '__new__' ? 'Tạo trang' : 'Lưu trang'}
                </Button>
              </div>
            }
          >
            <div className={styles.stack}>
              <div className={styles.formGrid3}>
                <FormField
                  id="info-slug"
                  label="Slug URL"
                  required
                  hint="VD: gioi-thieu, huong-dan-bao-quan"
                >
                  <input
                    id="info-slug"
                    className="admin-input mono"
                    placeholder="huong-dan-chon-size"
                    value={draft.slug}
                    onChange={(e) => setDraft((prev) => ({ ...prev, slug: e.target.value }))}
                  />
                </FormField>
                <FormField id="info-nav" label="Tên hiển thị ở thanh bên" required>
                  <input
                    id="info-nav"
                    className="admin-input"
                    placeholder="VD: Hướng dẫn chọn cỡ"
                    value={draft.navLabel}
                    onChange={(e) => setDraft((prev) => ({ ...prev, navLabel: e.target.value }))}
                  />
                </FormField>
                <FormField id="info-order" label="Thứ tự sắp xếp">
                  <input
                    id="info-order"
                    type="number"
                    className="admin-input mono"
                    value={draft.sortOrder}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid2}>
                <FormField id="info-title" label="Tiêu đề chính (H1)" required>
                  <input
                    id="info-title"
                    className="admin-input"
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  />
                </FormField>
                <FormField id="info-eyebrow" label="Nhãn phân loại (Eyebrow)">
                  <input
                    id="info-eyebrow"
                    className="admin-input"
                    placeholder="VD: Hướng dẫn, Chính sách khách hàng..."
                    value={draft.eyebrow}
                    onChange={(e) => setDraft((prev) => ({ ...prev, eyebrow: e.target.value }))}
                  />
                </FormField>
              </div>

              <FormField id="info-lead" label="Đoạn mở đầu (Lead)">
                <textarea
                  id="info-lead"
                  className="admin-textarea"
                  rows={2}
                  value={draft.lead}
                  onChange={(e) => setDraft((prev) => ({ ...prev, lead: e.target.value }))}
                />
              </FormField>

              <FormField
                id="info-notice"
                label="Thông báo lưu ý đầu trang (để trống nếu đã duyệt chính thức)"
                hint="Xóa trắng ô này để ẩn hộp thông báo “Nội dung đang chờ duyệt” trên trang khách hàng."
              >
                <textarea
                  id="info-notice"
                  className="admin-textarea"
                  rows={2}
                  placeholder="Để trống để ẩn thông báo chờ duyệt..."
                  value={draft.approvalNotice ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, approvalNotice: e.target.value || null }))
                  }
                />
              </FormField>

              <label className={styles.checkToggle}>
                <input
                  type="checkbox"
                  checked={draft.isPublished}
                  onChange={(e) => setDraft((prev) => ({ ...prev, isPublished: e.target.checked }))}
                />
                <span>Công bố trang này trên cửa hàng (:5173)</span>
              </label>
            </div>
          </Panel>

          <Panel
            title={`Các mục nội dung trong trang (${draft.sections.length})`}
            subtitle="Mỗi mục gồm tiêu đề, tóm tắt và danh sách gạch đầu dòng chi tiết."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    sections: [
                      ...prev.sections,
                      {
                        id: `muc-${prev.sections.length + 1}`,
                        heading: 'Mục mới',
                        summary: '',
                        outlinePoints: [''],
                        pendingMerchantCopy: false,
                        badgeLabel: null,
                      },
                    ],
                  }))
                }
              >
                Thêm mục nội dung
              </Button>
            }
          >
            <div className={styles.cardList}>
              {draft.sections.map((section, sIdx) => (
                <div key={`${section.id}-${sIdx}`} className={styles.subCard}>
                  <div className={styles.subCardHeader}>
                    <span className={styles.subCardTitle}>
                      <Badge tone="info">Mục {sIdx + 1}</Badge>
                      <span>{section.heading || 'Chưa có tiêu đề'}</span>
                    </span>
                    <div className={styles.subCardActions}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={sIdx === 0}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: moveItem(prev.sections, sIdx, -1),
                          }))
                        }
                      >
                        <ArrowUpIcon size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={sIdx === draft.sections.length - 1}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: moveItem(prev.sections, sIdx, 1),
                          }))
                        }
                      >
                        <ArrowDownIcon size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            sections: prev.sections.filter((_, i) => i !== sIdx),
                          }))
                        }
                      >
                        <TrashIcon size={14} />
                      </Button>
                    </div>
                  </div>

                  <div className={styles.formGrid2}>
                    <FormField id={`sec-head-${sIdx}`} label="Tiêu đề mục">
                      <input
                        id={`sec-head-${sIdx}`}
                        className="admin-input"
                        value={section.heading}
                        onChange={(e) =>
                          updateSection(sIdx, (s) => ({ ...s, heading: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField id={`sec-badge-${sIdx}`} label="Nhãn góc phải (tùy chọn)">
                      <input
                        id={`sec-badge-${sIdx}`}
                        className="admin-input"
                        placeholder="VD: Chính thức, Hướng dẫn chi tiết..."
                        value={section.badgeLabel ?? ''}
                        onChange={(e) =>
                          updateSection(sIdx, (s) => ({
                            ...s,
                            badgeLabel: e.target.value || null,
                          }))
                        }
                      />
                    </FormField>
                  </div>

                  <FormField id={`sec-sum-${sIdx}`} label="Đoạn tóm tắt">
                    <textarea
                      id={`sec-sum-${sIdx}`}
                      className="admin-textarea"
                      rows={2}
                      value={section.summary}
                      onChange={(e) =>
                        updateSection(sIdx, (s) => ({ ...s, summary: e.target.value }))
                      }
                    />
                  </FormField>

                  <label className={styles.checkToggle}>
                    <input
                      type="checkbox"
                      checked={section.pendingMerchantCopy}
                      onChange={(e) =>
                        updateSection(sIdx, (s) => ({
                          ...s,
                          pendingMerchantCopy: e.target.checked,
                        }))
                      }
                    />
                    <span>Gắn nhãn “Chờ duyệt nội dung” (bỏ chọn khi đã hoàn thiện)</span>
                  </label>

                  <div className={styles.stack} style={{ gap: 8 }}>
                    <div className={styles.subCardHeader}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                        Các ý chi tiết ({section.outlinePoints.length})
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<PlusIcon size={13} />}
                        onClick={() =>
                          updateSection(sIdx, (s) => ({
                            ...s,
                            outlinePoints: [...s.outlinePoints, ''],
                          }))
                        }
                      >
                        Thêm ý
                      </Button>
                    </div>
                    {section.outlinePoints.map((pt, pIdx) => (
                      <div key={pIdx} className={styles.bulletRow}>
                        <input
                          type="text"
                          className="admin-input"
                          placeholder={`Ý chi tiết #${pIdx + 1}...`}
                          value={pt}
                          onChange={(e) =>
                            updateSection(sIdx, (s) => ({
                              ...s,
                              outlinePoints: s.outlinePoints.map((val, i) =>
                                i === pIdx ? e.target.value : val,
                              ),
                            }))
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            updateSection(sIdx, (s) => ({
                              ...s,
                              outlinePoints: s.outlinePoints.filter((_, i) => i !== pIdx),
                            }))
                          }
                        >
                          <TrashIcon size={14} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
