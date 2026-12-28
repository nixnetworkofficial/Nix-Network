import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  MousePointerClick,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  type StudioFilterPillConfig,
  type StudioSectionConfig,
  type StudioSiteCopy,
} from '../utils/studioCms';
import { STUDIO_ICON_OPTIONS, resolveStudioIcon } from './StudioIconRegistry';

interface StudioSectionsManagerProps {
  sections: StudioSectionConfig[];
  siteCopy: StudioSiteCopy;
  onChangeSections: (next: StudioSectionConfig[]) => void;
  onChangeCopy: (patch: Partial<StudioSiteCopy>) => void;
}

export function StudioSectionsManager({
  sections,
  siteCopy,
  onChangeSections,
  onChangeCopy,
}: StudioSectionsManagerProps) {
  const [expandedSecId, setExpandedSecId] = useState<string | null>(sections[0]?.id ?? null);
  const [newSecLabel, setNewSecLabel] = useState('');
  const [newSecIcon, setNewSecIcon] = useState('package');
  const [newSecNotice, setNewSecNotice] = useState('');
  const [newFilterDrafts, setNewFilterDrafts] = useState<
    Record<string, { label: string; icon: string }>
  >({});
  const [confirmDeleteSecId, setConfirmDeleteSecId] = useState<string | null>(null);

  const handleAddSection = () => {
    const label = newSecLabel.trim();
    if (!label) return;
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const id = `sec-${slug || 'custom'}-${Date.now().toString(36).slice(-4)}`;
    const next: StudioSectionConfig[] = [
      ...sections,
      {
        id,
        label,
        icon: newSecIcon,
        notice: newSecNotice.trim(),
        hidden: false,
        isCustom: true,
        filters: [],
      },
    ];
    onChangeSections(next);
    setExpandedSecId(id);
    setNewSecLabel('');
    setNewSecNotice('');
  };

  const updateSection = (id: string, patch: Partial<StudioSectionConfig>) => {
    onChangeSections(sections.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveSection = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeSections(copy);
  };

  const deleteSection = (id: string) => {
    if (sections.length <= 1) return;
    if (confirmDeleteSecId !== id) {
      setConfirmDeleteSecId(id);
      window.setTimeout(() => setConfirmDeleteSecId(null), 3500);
      return;
    }
    onChangeSections(sections.filter((s) => s.id !== id));
    setConfirmDeleteSecId(null);
    if (expandedSecId === id) setExpandedSecId(null);
  };

  const handleAddFilter = (secId: string) => {
    const draft = newFilterDrafts[secId] ?? { label: '', icon: 'sparkles' };
    const label = draft.label.trim();
    if (!label) return;
    const filter: StudioFilterPillConfig = {
      id: `flt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      label,
      value: label,
      icon: draft.icon || 'sparkles',
      hidden: false,
      isCustom: true,
    };
    const sec = sections.find((s) => s.id === secId);
    if (!sec) return;
    updateSection(secId, { filters: [...sec.filters, filter] });
    setNewFilterDrafts((prev) => ({ ...prev, [secId]: { label: '', icon: 'sparkles' } }));
  };

  const updateFilter = (
    secId: string,
    filterId: string,
    patch: Partial<StudioFilterPillConfig>
  ) => {
    const sec = sections.find((s) => s.id === secId);
    if (!sec) return;
    updateSection(secId, {
      filters: sec.filters.map((f) => (f.id === filterId ? { ...f, ...patch } : f)),
    });
  };

  const moveFilter = (secId: string, index: number, delta: number) => {
    const sec = sections.find((s) => s.id === secId);
    if (!sec) return;
    const target = index + delta;
    if (target < 0 || target >= sec.filters.length) return;
    const copy = [...sec.filters];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    updateSection(secId, { filters: copy });
  };

  const deleteFilter = (secId: string, filterId: string) => {
    const sec = sections.find((s) => s.id === secId);
    if (!sec) return;
    updateSection(secId, {
      filters: sec.filters.filter((f) => f.id !== filterId),
    });
  };

  return (
    <div className="space-y-5">
      {/* Add New Main Section */}
      <div className="rounded-2xl border border-[#00ff88]/30 bg-[#080B0A] p-4 space-y-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#00ff88]">
            Add New Main Storefront Section
          </h3>
          <p className="mt-0.5 text-[11px] text-[#71717a]">
            Create new top-level tabs like Bundles, Templates, or Consulting anytime.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-12">
          <input
            type="text"
            value={newSecLabel}
            onChange={(e) => setNewSecLabel(e.target.value)}
            placeholder="e.g., Bundles or Templates"
            className="sm:col-span-5 h-10 rounded-xl border border-[#18181b] bg-black px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00ff88]/60 focus:outline-none"
          />
          <select
            value={newSecIcon}
            onChange={(e) => setNewSecIcon(e.target.value)}
            className="sm:col-span-4 h-10 rounded-xl border border-[#18181b] bg-black px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
          >
            {STUDIO_ICON_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Icon: {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddSection}
            disabled={!newSecLabel.trim()}
            className="btn-tactile sm:col-span-3 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#00ff88] px-3 text-xs font-bold text-black disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Tab
          </button>
        </div>

        <input
          type="text"
          value={newSecNotice}
          onChange={(e) => setNewSecNotice(e.target.value)}
          placeholder="Optional banner notice shown under this section's tabs..."
          className="h-9 w-full rounded-xl border border-[#18181b] bg-black px-3 text-xs text-[#d4d4d8] placeholder-[#52525b] focus:border-[#00ff88]/60 focus:outline-none"
        />
      </div>

      {/* Main Sections List */}
      <div className="space-y-3">
        {sections.map((sec, sIdx) => {
          const isOpen = expandedSecId === sec.id;
          const SecIcon = resolveStudioIcon(sec.icon);
          const draft = newFilterDrafts[sec.id] ?? { label: '', icon: 'sparkles' };

          return (
            <div
              key={sec.id}
              className={`rounded-2xl border transition-colors ${
                isOpen
                  ? 'border-[#00ff88]/40 bg-[#080B0A]'
                  : 'border-[#18181b] bg-[#060807] hover:border-[#27272a]'
              } ${sec.hidden ? 'opacity-65' : ''}`}
            >
              {/* Section Row Header */}
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setExpandedSecId(isOpen ? null : sec.id)}
                  className="flex flex-1 items-center gap-3 text-left min-w-0"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00ff88]/25 bg-[#00ff88]/10 text-[#00ff88] shrink-0">
                    <SecIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-white truncate">
                        {sec.label}
                      </span>
                      {sec.hidden && (
                        <span className="rounded-full border border-[#27272a] bg-black px-2 py-0.5 font-mono text-[9px] text-[#71717a]">
                          HIDDEN
                        </span>
                      )}
                      {sec.isCustom && (
                        <span className="rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2 py-0.5 font-mono text-[9px] text-[#00ff88]">
                          CUSTOM
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[10px] text-[#71717a]">
                      {sec.filters.length} filter pills • Tab #{sIdx + 1}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveSection(sIdx, -1)}
                    disabled={sIdx === 0}
                    aria-label="Move section up"
                    className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#a1a1aa] hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(sIdx, 1)}
                    disabled={sIdx === sections.length - 1}
                    aria-label="Move section down"
                    className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#a1a1aa] hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedSecId(isOpen ? null : sec.id)}
                    aria-label="Expand section settings"
                    className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#18181b] bg-black text-[#a1a1aa] hover:text-white"
                  >
                    {isOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Section Detail Editor */}
              {isOpen && (
                <div className="border-t border-[#18181b] px-4 py-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-[11px] font-medium text-[#a1a1aa]">
                        Tab Label
                      </label>
                      <input
                        type="text"
                        value={sec.label}
                        onChange={(e) => updateSection(sec.id, { label: e.target.value })}
                        className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-[#a1a1aa]">
                        Tab Icon
                      </label>
                      <select
                        value={sec.icon}
                        onChange={(e) => updateSection(sec.id, { icon: e.target.value })}
                        className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-2.5 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
                      >
                        {STUDIO_ICON_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-[#a1a1aa]">
                      Optional Section Notice Banner
                    </label>
                    <input
                      type="text"
                      value={sec.notice ?? ''}
                      onChange={(e) => updateSection(sec.id, { notice: e.target.value })}
                      placeholder="e.g., Safe creator preset kits delivered after request..."
                      className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-[#d4d4d8] focus:border-[#00ff88]/60 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => updateSection(sec.id, { hidden: !sec.hidden })}
                      className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold ${
                        sec.hidden
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                          : 'border-[#18181b] bg-black text-[#d4d4d8] hover:border-[#27272a]'
                      }`}
                    >
                      {sec.hidden ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hidden from Storefront
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#00ff88]" />
                          Active &amp; Visible
                        </>
                      )}
                    </button>

                    {sections.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteSection(sec.id)}
                        className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold ${
                          confirmDeleteSecId === sec.id
                            ? 'border-red-500/60 bg-red-500/20 text-red-200'
                            : 'border-red-500/30 bg-black text-red-300 hover:bg-red-500/10'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {confirmDeleteSecId === sec.id ? 'Confirm Delete' : 'Delete Section'}
                      </button>
                    )}
                  </div>

                  {/* Sub-Category Filter Pills */}
                  <div className="border-t border-[#18181b] pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#a1a1aa]">
                        Sub-Category Filter Pills
                      </h4>
                      <span className="font-mono text-[10px] text-[#71717a]">
                        {sec.filters.length} pills
                      </span>
                    </div>

                    {sec.filters.length > 0 && (
                      <div className="space-y-2">
                        {sec.filters.map((flt, fIdx) => {
                          const FltIcon = resolveStudioIcon(flt.icon);
                          return (
                            <div
                              key={flt.id}
                              className={`flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border border-[#18181b] bg-black px-2.5 py-2 ${
                                flt.hidden ? 'opacity-55' : ''
                              }`}
                            >
                              <FltIcon className="h-3.5 w-3.5 text-[#00ff88] shrink-0" />
                              <input
                                type="text"
                                value={flt.label}
                                onChange={(e) =>
                                  updateFilter(sec.id, flt.id, { label: e.target.value })
                                }
                                placeholder="Pill label"
                                className="h-8 flex-1 min-w-[110px] rounded-lg border border-[#18181b] bg-[#080B0A] px-2.5 text-xs text-white focus:border-[#00ff88]/50 focus:outline-none"
                              />
                              <select
                                value={flt.icon}
                                onChange={(e) =>
                                  updateFilter(sec.id, flt.id, { icon: e.target.value })
                                }
                                className="h-8 w-24 rounded-lg border border-[#18181b] bg-[#080B0A] px-2 text-[11px] text-[#d4d4d8] focus:border-[#00ff88]/50 focus:outline-none"
                              >
                                {STUDIO_ICON_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => moveFilter(sec.id, fIdx, -1)}
                                  disabled={fIdx === 0}
                                  aria-label="Move pill up"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#18181b] text-[#71717a] hover:text-white disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveFilter(sec.id, fIdx, 1)}
                                  disabled={fIdx === sec.filters.length - 1}
                                  aria-label="Move pill down"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#18181b] text-[#71717a] hover:text-white disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFilter(sec.id, flt.id, { hidden: !flt.hidden })
                                  }
                                  aria-label="Toggle pill visibility"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#18181b] text-[#a1a1aa] hover:text-white"
                                >
                                  {flt.hidden ? (
                                    <EyeOff className="h-3 w-3 text-amber-300" />
                                  ) : (
                                    <Eye className="h-3 w-3 text-[#00ff88]" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteFilter(sec.id, flt.id)}
                                  aria-label="Delete filter pill"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-500/25 text-red-300 hover:bg-red-500/10"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Add New Filter Pill */}
                    <div className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
                      <input
                        type="text"
                        value={draft.label}
                        onChange={(e) =>
                          setNewFilterDrafts((prev) => ({
                            ...prev,
                            [sec.id]: { ...draft, label: e.target.value },
                          }))
                        }
                        placeholder="Add new filter pill (e.g., Motion Graphics)"
                        className="h-9 flex-1 min-w-[160px] rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white placeholder-[#52525b] focus:border-[#00ff88]/50 focus:outline-none"
                      />
                      <select
                        value={draft.icon}
                        onChange={(e) =>
                          setNewFilterDrafts((prev) => ({
                            ...prev,
                            [sec.id]: { ...draft, icon: e.target.value },
                          }))
                        }
                        className="h-9 w-28 rounded-lg border border-[#18181b] bg-black px-2 text-xs text-[#d4d4d8] focus:border-[#00ff88]/50 focus:outline-none"
                      >
                        {STUDIO_ICON_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAddFilter(sec.id)}
                        disabled={!draft.label.trim()}
                        className="btn-tactile inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[#00ff88]/40 bg-[#00ff88]/10 px-3 text-xs font-bold text-[#00ff88] hover:bg-[#00ff88] hover:text-black disabled:opacity-40 shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Pill
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Card & Action Button Labels */}
      <div className="rounded-2xl border border-[#18181b] bg-[#080B0A] p-4 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white">
          <MousePointerClick className="h-4 w-4 text-[#00ff88]" />
          <span>Card &amp; Action Button Labels</span>
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              Primary Add Button
            </label>
            <input
              type="text"
              value={siteCopy.addToCartLabel}
              onChange={(e) => onChangeCopy({ addToCartLabel: e.target.value })}
              placeholder="Add to Cart"
              className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              Inspect / Details Button
            </label>
            <input
              type="text"
              value={siteCopy.viewDetailsLabel}
              onChange={(e) => onChangeCopy({ viewDetailsLabel: e.target.value })}
              placeholder="View Details"
              className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              Free Tool Request Button
            </label>
            <input
              type="text"
              value={siteCopy.requestAccessLabel}
              onChange={(e) => onChangeCopy({ requestAccessLabel: e.target.value })}
              placeholder="Request Access"
              className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#a1a1aa]">
              Checkout Submit Button
            </label>
            <input
              type="text"
              value={siteCopy.checkoutNowLabel}
              onChange={(e) => onChangeCopy({ checkoutNowLabel: e.target.value })}
              placeholder="Confirm & Send Order"
              className="mt-1 h-9 w-full rounded-lg border border-[#18181b] bg-black px-3 text-xs text-white focus:border-[#00ff88]/60 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
