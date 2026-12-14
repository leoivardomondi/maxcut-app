import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Info, PlusCircle, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, getUnitShortSuffix, parseDimension } from '../core/units';
import {
  EdgingMaterial,
  GrainDirection,
  PanelEdging,
  PanelGrooveItem,
  PanelGrooveSpec,
  PanelHoleItem,
  PanelHoleSpec,
  PanelItem,
  PanelRotationMode,
} from '../core/types';
import {
  MaterialSelectorModal,
  MaterialSelectorTarget,
} from './MaterialSelectorModal';
import { PanelDefaultsModal } from './PanelDefaultsModal';
import { GroovesHolesModal } from './GroovesHolesModal';
import { BoardGrainConfirmModal } from './BoardGrainConfirmModal';
import {
  loadPanelNameHistory,
  recordPanelNameHistory,
  removePanelNameHistory,
} from '../core/panelNameHistory';

interface AutocompleteItem {
  id: string;
  name: string;
  code?: string;
}

interface AutocompleteMaterialInputProps {
  items: AutocompleteItem[];
  selectedId: string;
  onSelectId: (id: string) => void;
  onAdvanceNext: () => void;
  onOpenSelector: () => void;
  onAddNewMaterial?: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  allowEmpty?: boolean;
  isInvalid?: boolean;
  openOnEmptyFocus?: boolean;
  autoOpenDropdown?: boolean;
  title?: string;
}

const AutocompleteMaterialInput: React.FC<AutocompleteMaterialInputProps> = ({
  items,
  selectedId,
  onSelectId,
  onAdvanceNext,
  onOpenSelector,
  onAddNewMaterial,
  inputRef,
  allowEmpty = true,
  isInvalid = false,
  openOnEmptyFocus = true,
  autoOpenDropdown = true,
  title = 'Select Material',
}) => {
  const sortedItems = useMemo(
    () => [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [items]
  );

  const committedItem = useMemo(
    () => sortedItems.find((i) => i.id === selectedId) ?? null,
    [sortedItems, selectedId]
  );

  const [inputText, setInputText] = useState(committedItem?.name ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hasUncommittedMatch, setHasUncommittedMatch] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isFocused, setIsFocused] = useState(false);

  const lastKeyWasBackspaceRef = useRef(false);
  const liveSelectedIdRef = useRef<string | null>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  // Keep inputText synced when selectedId changes externally (e.g. Material Selector, Edged All Round, No Edging)
  useEffect(() => {
    if (liveSelectedIdRef.current !== null && liveSelectedIdRef.current === selectedId) {
      liveSelectedIdRef.current = null;
      return;
    }
    liveSelectedIdRef.current = null;
    setInputText(committedItem?.name ?? '');
    setSearchQuery('');
    setHasUncommittedMatch(false);
    setDropdownOpen(false);
  }, [committedItem?.id, committedItem?.name, selectedId]);

  // Keep full ascending list visible (like native Windows ComboBox) when prefix-matching,
  // or filter by substring if no prefix match exists.
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedItems;
    const hasPrefix = sortedItems.some((i) => i.name.toLowerCase().startsWith(q));
    if (hasPrefix) return sortedItems;
    const containsMatches = sortedItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.code || '').toLowerCase().includes(q)
    );
    return containsMatches.length > 0 ? containsMatches : sortedItems;
  }, [sortedItems, searchQuery]);

  // Auto-scroll highlighted match into view inside the dropdown
  useEffect(() => {
    if (!dropdownOpen || highlightedIndex < 0 || !listContainerRef.current) return;
    const row = listContainerRef.current.querySelector<HTMLElement>(
      `[data-combo-idx="${highlightedIndex}"]`
    );
    row?.scrollIntoView({ block: 'nearest' });
  }, [dropdownOpen, highlightedIndex]);

  const liveSelect = (id: string) => {
    liveSelectedIdRef.current = id;
    onSelectId(id);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    const isDeleting = lastKeyWasBackspaceRef.current;

    if (rawVal.trim() === '' || rawVal.trim() === '0') {
      setInputText(rawVal);
      setSearchQuery('');
      setHighlightedIndex(-1);
      setDropdownOpen(autoOpenDropdown && rawVal.trim() === '');
      setHasUncommittedMatch(true);
      liveSelect('');
      return;
    }

    setSearchQuery(rawVal);
    setDropdownOpen(autoOpenDropdown);
    setHasUncommittedMatch(true);

    // Inline prefill (SuggestAppend) + live selection when typing forward and a prefix match exists
    const lower = rawVal.toLowerCase();
    const prefixIndices: number[] = [];
    for (let idx = 0; idx < sortedItems.length; idx++) {
      if (sortedItems[idx].name.toLowerCase().startsWith(lower)) {
        prefixIndices.push(idx);
      }
    }
    const prefixIdx = prefixIndices.length > 0 ? prefixIndices[0] : -1;
    const prefixMatch = prefixIdx >= 0 ? sortedItems[prefixIdx] : undefined;

    if (prefixMatch && !isDeleting) {
      setHighlightedIndex(prefixIdx);
      setInputText(prefixMatch.name);
      liveSelect(prefixMatch.id);
      // Close the dropdown automatically once narrowed to a single unique prefix match (like Original MaxCut)
      setDropdownOpen(autoOpenDropdown && prefixIndices.length > 1);
      const startSel = rawVal.length;
      const endSel = prefixMatch.name.length;
      requestAnimationFrame(() => {
        if (inputRef.current && document.activeElement === inputRef.current) {
          inputRef.current.setSelectionRange(startSel, endSel);
        }
      });
    } else if (prefixMatch) {
      setHighlightedIndex(prefixIdx);
      setInputText(rawVal);
      liveSelect(prefixMatch.id);
      setDropdownOpen(autoOpenDropdown);
    } else {
      const containsMatch = sortedItems.find(
        (i) => i.name.toLowerCase().includes(lower) || (i.code || '').toLowerCase().includes(lower)
      );
      setHighlightedIndex(containsMatch ? 0 : -1);
      setInputText(rawVal);
      if (containsMatch) {
        liveSelect(containsMatch.id);
      }
    }
  };

  const commitCandidate = (candidate: AutocompleteItem | null) => {
    if (candidate) {
      onSelectId(candidate.id);
      setInputText(candidate.name);
      setSearchQuery('');
      setDropdownOpen(false);
      setHasUncommittedMatch(false);
      requestAnimationFrame(() => {
        if (inputRef.current && document.activeElement === inputRef.current) {
          const len = candidate.name.length;
          inputRef.current.setSelectionRange(len, len);
        }
      });
    } else if (allowEmpty) {
      onSelectId('');
      setInputText('');
      setSearchQuery('');
      setDropdownOpen(false);
      setHasUncommittedMatch(false);
    } else if (committedItem) {
      setInputText(committedItem.name);
      setSearchQuery('');
      setDropdownOpen(false);
      setHasUncommittedMatch(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    lastKeyWasBackspaceRef.current =
      e.key === 'Backspace' || e.key === 'Delete';

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHasUncommittedMatch(true);
      }
      const nextIdx =
        filteredItems.length > 0
          ? highlightedIndex < 0
            ? 0
            : (highlightedIndex + 1) % filteredItems.length
          : -1;
      setHighlightedIndex(nextIdx);
      if (nextIdx >= 0 && filteredItems[nextIdx]) {
        setInputText(filteredItems[nextIdx].name);
        liveSelect(filteredItems[nextIdx].id);
        setHasUncommittedMatch(true);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHasUncommittedMatch(true);
      }
      const prevIdx =
        filteredItems.length > 0
          ? highlightedIndex <= 0
            ? filteredItems.length - 1
            : highlightedIndex - 1
          : -1;
      setHighlightedIndex(prevIdx);
      if (prevIdx >= 0 && filteredItems[prevIdx]) {
        setInputText(filteredItems[prevIdx].name);
        liveSelect(filteredItems[prevIdx].id);
        setHasUncommittedMatch(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (dropdownOpen || hasUncommittedMatch) {
        e.preventDefault();
        e.stopPropagation();
        setInputText(committedItem?.name ?? '');
        setSearchQuery('');
        setDropdownOpen(false);
        setHasUncommittedMatch(false);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();

      if (hasUncommittedMatch || dropdownOpen) {
        const trimmed = inputText.trim();
        if ((trimmed === '' || trimmed === '0') && allowEmpty) {
          commitCandidate(null);
          onAdvanceNext();
          return;
        }
        const candidate =
          (highlightedIndex >= 0 ? filteredItems[highlightedIndex] : undefined) ??
          (trimmed ? sortedItems.find((i) => i.name.toLowerCase() === trimmed.toLowerCase()) : undefined) ??
          (trimmed ? filteredItems[0] : undefined) ??
          null;
        if (candidate) {
          commitCandidate(candidate);
        } else {
          setDropdownOpen(false);
          setHasUncommittedMatch(false);
        }
      }

      onAdvanceNext();
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    // Delay slightly so clicking a dropdown option with the mouse works first
    setTimeout(() => {
      setDropdownOpen(false);
      if (hasUncommittedMatch) {
        const trimmed = inputText.trim();
        if ((trimmed === '' || trimmed === '0') && allowEmpty) {
          onSelectId('');
          setInputText('');
        } else {
          const candidate =
            filteredItems[highlightedIndex] ??
            items.find((i) => i.name.toLowerCase() === trimmed.toLowerCase()) ??
            committedItem;
          if (candidate) {
            onSelectId(candidate.id);
            setInputText(candidate.name);
          } else {
            setInputText(committedItem?.name ?? '');
          }
        }
        setHasUncommittedMatch(false);
      }
    }, 140);
  };

  const showRedInvalid = isInvalid && !inputText.trim();
  const showAddNewOption = Boolean(onAddNewMaterial) && !searchQuery.trim();

  return (
    <div className="relative flex-1 flex items-center gap-1">
      <div className="relative flex-1">
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onFocus={(e) => {
            setIsFocused(true);
            e.target.select();
            if (!inputText.trim() && openOnEmptyFocus) {
              setSearchQuery('');
              setHighlightedIndex(-1);
              setDropdownOpen(true);
            }
          }}
          onBlur={handleBlur}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onDoubleClick={onOpenSelector}
          className={`w-full h-[21px] border border-[#7a7a7a] focus:border-[#0078d7] pl-1.5 pr-5 text-[11px] focus:outline-none ${
            showRedInvalid
              ? 'bg-[#ff0000] text-[#111]'
              : 'bg-white text-[#111]'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Toggle ${title} list`}
          onMouseDown={(e) => {
            e.preventDefault();
            if (dropdownOpen && isFocused) {
              setDropdownOpen(false);
            } else {
              inputRef.current?.focus();
              setSearchQuery('');
              setHighlightedIndex(-1);
              setDropdownOpen(true);
            }
          }}
          className={`absolute right-[1px] top-[1px] bottom-[1px] w-[16px] flex items-center justify-center border-l cursor-pointer ${
            isFocused
              ? 'border-[#7eb4ea] bg-gradient-to-b from-[#ecf4fc] to-[#dcecfa] text-[#111]'
              : 'border-[#c4c4c4] bg-gradient-to-b from-[#f3f3f3] to-[#dcdcdc] text-[#222]'
          }`}
        >
          <span className="text-[8px] leading-none">▼</span>
        </button>

        {/* Active Dropdown List (ascending alphabetical order) */}
        {dropdownOpen && isFocused && (filteredItems.length > 0 || showAddNewOption) && (
          <div
            ref={listContainerRef}
            className="absolute left-0 right-0 top-full z-50 max-h-[230px] overflow-y-auto border border-[#7a7a7a] bg-white shadow-md"
          >
            {showAddNewOption && (
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  setDropdownOpen(false);
                  onAddNewMaterial?.();
                }}
                className="px-1.5 py-[2px] text-[11px] text-[#111] hover:bg-[#0078d7] hover:text-white cursor-pointer truncate"
              >
                &lt;Add New Material&gt;
              </div>
            )}
            {filteredItems.map((item, idx) => {
              const isHighlighted = idx === highlightedIndex;
              return (
                <div
                  key={item.id}
                  data-combo-idx={idx}
                  onMouseDown={(e) => {
                    e.preventDefault(); // keep input focused so pressing Enter moves to next field!
                    commitCandidate(item);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`px-1.5 py-[2px] text-[11px] cursor-pointer truncate ${
                    isHighlighted
                      ? 'bg-[#e5e5e5] text-[#111] font-normal'
                      : 'text-[#111] hover:bg-[#0078d7] hover:text-white'
                  }`}
                >
                  {item.name}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenSelector}
        className="h-[21px] w-[22px] shrink-0 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#d5d5d5] text-[#222] flex items-center justify-center leading-none cursor-pointer"
        title={title}
      >
        ...
      </button>
    </div>
  );
};

interface AddPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingPanel?: PanelItem | null;
  onOpenMaterialsManager: (tab: 'sheets' | 'edging' | 'settings') => void;
}

export const AddPanelModal: React.FC<AddPanelModalProps> = ({
  isOpen,
  onClose,
  editingPanel = null,
  onOpenMaterialsManager,
}) => {
  const {
    unit,
    materials,
    setMaterials,
    edgingMaterials,
    groups,
    panels,
    setPanels,
    settings,
  } = useProjectStore();

  const suffix = getUnitShortSuffix(unit);

  const [name, setName] = useState('');
  const [lengthText, setLengthText] = useState(`0${suffix}`);
  const [widthText, setWidthText] = useState(`0${suffix}`);
  const [quantity, setQuantity] = useState(1);
  const [materialId, setMaterialId] = useState<string>('');
  const [edging, setEdging] = useState<PanelEdging>({});
  const [longExpText, setLongExpText] = useState(`0${suffix}`);
  const [shortExpText, setShortExpText] = useState(`0${suffix}`);
  const [notes, setNotes] = useState('');
  const [note2, setNote2] = useState('');
  const [note3, setNote3] = useState('');
  const [note4, setNote4] = useState('');
  const [groupTag, setGroupTag] = useState('');
  const [groupId, setGroupId] = useState<string>('');
  const [grain, setGrain] = useState<GrainDirection>('length');
  const [rotationMode, setRotationMode] = useState<PanelRotationMode>('allow_when_no_grain');
  const [includeEdgingOverride, setIncludeEdgingOverride] = useState<'default' | 'include' | 'exclude'>('default');
  const [reportTags, setReportTags] = useState('');
  const [materialTag, setMaterialTag] = useState('');
  const [edgingLength1Tag, setEdgingLength1Tag] = useState('');
  const [edgingLength2Tag, setEdgingLength2Tag] = useState('');
  const [edgingWidth1Tag, setEdgingWidth1Tag] = useState('');
  const [edgingWidth2Tag, setEdgingWidth2Tag] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Preview & machining editor toggles
  const [showEdging, setShowEdging] = useState(true);
  const [showHoles, setShowHoles] = useState(false);
  const [showGrooving, setShowGrooving] = useState(false);
  const [groovesList, setGroovesList] = useState<PanelGrooveItem[]>([]);
  const [holesList, setHolesList] = useState<PanelHoleItem[]>([]);
  const [groovesHolesOpen, setGroovesHolesOpen] = useState(false);
  const [groovesHolesTab, setGroovesHolesTab] = useState<'grooves' | 'holes'>('grooves');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [advRotationOpen, setAdvRotationOpen] = useState(false);
  const [advEdgingOpen, setAdvEdgingOpen] = useState(false);
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [showModalShortcuts, setShowModalShortcuts] = useState(false);
  const [showPanelDefaultsModal, setShowPanelDefaultsModal] = useState(false);
  const [selectorTarget, setSelectorTarget] =
    useState<MaterialSelectorTarget | null>(null);
  const [nameHistory, setNameHistory] = useState<string[]>(() => loadPanelNameHistory());
  const [nameDropdownOpen, setNameDropdownOpen] = useState(false);
  const [nameHighlightIdx, setNameHighlightIdx] = useState(-1);
  const [reopening, setReopening] = useState(false);
  const reopenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNameHistory(loadPanelNameHistory());
      setNameDropdownOpen(false);
      setNameHighlightIdx(-1);
      setReopening(false);
    } else if (reopenTimerRef.current !== null) {
      window.clearTimeout(reopenTimerRef.current);
      reopenTimerRef.current = null;
    }
    return () => {
      if (reopenTimerRef.current !== null) {
        window.clearTimeout(reopenTimerRef.current);
        reopenTimerRef.current = null;
      }
    };
  }, [isOpen]);

  const nameSuggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q) return nameHistory;
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const item of nameHistory) {
      const lower = item.toLowerCase();
      if (lower.startsWith(q)) startsWith.push(item);
      else if (lower.includes(q)) contains.push(item);
    }
    return [...startsWith, ...contains];
  }, [name, nameHistory]);

  // Refs for Enter-to-advance across all form fields
  const nameInputRef = useRef<HTMLInputElement>(null);
  const lengthInputRef = useRef<HTMLInputElement>(null);
  const widthInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const materialInputRef = useRef<HTMLInputElement>(null);
  const edgeL1Ref = useRef<HTMLInputElement>(null);
  const edgeL2Ref = useRef<HTMLInputElement>(null);
  const edgeW1Ref = useRef<HTMLInputElement>(null);
  const edgeW2Ref = useRef<HTMLInputElement>(null);
  const holeL1Ref = useRef<HTMLInputElement>(null);
  const holeL2Ref = useRef<HTMLInputElement>(null);
  const holeW1Ref = useRef<HTMLInputElement>(null);
  const holeW2Ref = useRef<HTMLInputElement>(null);
  const grooveL1Ref = useRef<HTMLInputElement>(null);
  const grooveL2Ref = useRef<HTMLInputElement>(null);
  const grooveW1Ref = useRef<HTMLInputElement>(null);
  const grooveW2Ref = useRef<HTMLInputElement>(null);
  const longExpInputRef = useRef<HTMLInputElement>(null);
  const shortExpInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);

  const focusField = (ref: React.RefObject<HTMLInputElement>) => {
    if (ref.current) {
      ref.current.focus();
      ref.current.select();
    }
  };

  const [holes, setHoles] = useState<PanelHoleSpec>({
    enabled: false,
    edge: 'length1',
    offsetFromEdge: 22 / 25.4,
    distanceFromEnds: 100 / 25.4,
    diameter: 35 / 25.4,
    depth: 12 / 25.4,
  });

  const [grooving, setGrooving] = useState<PanelGrooveSpec>({
    enabled: false,
    direction: 'length',
    offsetFromEdge: 18 / 25.4,
    width: 4 / 25.4,
    depth: 6 / 25.4,
  });

  const resetForm = () => {
    const pd = settings.panelDefaults;
    setName('');
    setLengthText(`0${suffix}`);
    setWidthText(`0${suffix}`);
    setQuantity(1);
    setMaterialId(settings.defaultMaterialId || '');
    setEdging({});
    setLongExpText(formatDimension(pd?.longExpansion ?? 0, unit, true));
    setShortExpText(formatDimension(pd?.shortExpansion ?? 0, unit, true));
    setNotes('');
    setNote2('');
    setNote3('');
    setNote4('');
    setGroupTag('');
    setGroupId('');
    setReportTags('');
    setMaterialTag('');
    setEdgingLength1Tag('');
    setEdgingLength2Tag('');
    setEdgingWidth1Tag('');
    setEdgingWidth2Tag('');
    setIncludeEdgingOverride('default');
    const defRot: PanelRotationMode =
      pd?.optimizerPanelRotation === 'Never Rotate'
        ? 'never_rotate'
        : pd?.optimizerPanelRotation === 'Always Rotate' ||
            pd?.optimizerPanelRotation === 'Always Allow Rotation'
          ? 'always_allow'
          : pd?.optimizerPanelRotation === 'Force (Always Rotated)'
            ? 'force_rotated'
            : 'allow_when_no_grain';
    setRotationMode(defRot);
    setGrain(defRot === 'always_allow' ? 'none' : defRot === 'force_rotated' ? 'width' : 'length');
    setShowHoles(false);
    setShowGrooving(false);
    setGroovesList([]);
    setHolesList([]);
    setHoles((prev) => ({ ...prev, enabled: false }));
    setGrooving((prev) => ({ ...prev, enabled: false }));
    setShowAdvanced(false);
    setAdvRotationOpen(false);
    setAdvEdgingOpen(false);
    setShowTagsModal(false);
    setValidationError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (editingPanel) {
      setName(editingPanel.name);
      setLengthText(formatDimension(editingPanel.length, unit, true));
      setWidthText(formatDimension(editingPanel.width, unit, true));
      setQuantity(editingPanel.quantity);
      setMaterialId(editingPanel.materialId);
      setEdging({ ...editingPanel.edging });
      setLongExpText(formatDimension(editingPanel.longExpansion ?? 0, unit, true));
      setShortExpText(formatDimension(editingPanel.shortExpansion ?? 0, unit, true));
      setNotes(editingPanel.notes || '');
      setNote2(editingPanel.note2 || '');
      setNote3(editingPanel.note3 || '');
      setNote4(editingPanel.note4 || '');
      setGroupTag(editingPanel.groupTag || '');
      setGroupId(editingPanel.groupId || '');
      setReportTags(editingPanel.reportTags || '');
      setMaterialTag(editingPanel.materialTag || '');
      setEdgingLength1Tag(editingPanel.edgingLength1Tag || '');
      setEdgingLength2Tag(editingPanel.edgingLength2Tag || '');
      setEdgingWidth1Tag(editingPanel.edgingWidth1Tag || '');
      setEdgingWidth2Tag(editingPanel.edgingWidth2Tag || '');
      setIncludeEdgingOverride(editingPanel.includeEdgingThicknessOverride || 'default');
      setGrain(editingPanel.grain);
      setRotationMode(
        editingPanel.rotationMode ||
          (editingPanel.grain === 'none'
            ? 'always_allow'
            : editingPanel.grain === 'width'
              ? 'force_rotated'
              : 'allow_when_no_grain')
      );
      setGroovesList(editingPanel.groovesList ? editingPanel.groovesList.map((g) => ({ ...g })) : []);
      setHolesList(editingPanel.holesList ? editingPanel.holesList.map((h) => ({ ...h })) : []);
      setShowHoles(Boolean(editingPanel.holes?.enabled || (editingPanel.holesList?.length ?? 0) > 0));
      setShowGrooving(Boolean(editingPanel.grooving?.enabled || (editingPanel.groovesList?.length ?? 0) > 0));
      if (editingPanel.holes) setHoles(editingPanel.holes);
      if (editingPanel.grooving) setGrooving(editingPanel.grooving);
      setValidationError(null);
    } else if (panels.length > 0) {
      // Pre-fill from this project's most recent panel entry, with Quantity always at 1
      const recent = panels[panels.length - 1];
      const ts = Date.now();
      setName(recent.name === 'Panel' ? '' : recent.name);
      setLengthText(formatDimension(recent.length, unit, true));
      setWidthText(formatDimension(recent.width, unit, true));
      setQuantity(1);
      setMaterialId(recent.materialId);
      setEdging({ ...recent.edging });
      setLongExpText(formatDimension(recent.longExpansion ?? 0, unit, true));
      setShortExpText(formatDimension(recent.shortExpansion ?? 0, unit, true));
      setNotes(recent.notes || '');
      setNote2(recent.note2 || '');
      setNote3(recent.note3 || '');
      setNote4(recent.note4 || '');
      setGroupTag(recent.groupTag || '');
      setGroupId(recent.groupId || '');
      setReportTags(recent.reportTags || '');
      setMaterialTag(recent.materialTag || '');
      setEdgingLength1Tag(recent.edgingLength1Tag || '');
      setEdgingLength2Tag(recent.edgingLength2Tag || '');
      setEdgingWidth1Tag(recent.edgingWidth1Tag || '');
      setEdgingWidth2Tag(recent.edgingWidth2Tag || '');
      setIncludeEdgingOverride(recent.includeEdgingThicknessOverride || 'default');
      setGrain(recent.grain);
      setRotationMode(
        recent.rotationMode ||
          (recent.grain === 'none'
            ? 'always_allow'
            : recent.grain === 'width'
              ? 'force_rotated'
              : 'allow_when_no_grain')
      );
      setGroovesList(
        recent.groovesList
          ? recent.groovesList.map((g, idx) => ({ ...g, id: `grv-${ts}-${idx}` }))
          : []
      );
      setHolesList(
        recent.holesList
          ? recent.holesList.map((h, idx) => ({ ...h, id: `hol-${ts}-${idx}` }))
          : []
      );
      setShowHoles(Boolean(recent.holes?.enabled || (recent.holesList?.length ?? 0) > 0));
      setShowGrooving(Boolean(recent.grooving?.enabled || (recent.groovesList?.length ?? 0) > 0));
      if (recent.holes) setHoles({ ...recent.holes });
      if (recent.grooving) setGrooving({ ...recent.grooving });
      setShowAdvanced(false);
      setAdvRotationOpen(false);
      setAdvEdgingOpen(false);
      setShowTagsModal(false);
      setValidationError(null);
    } else {
      resetForm();
    }
    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen, editingPanel, unit]);

  const edgingMap = useMemo(() => {
    const map: Record<string, EdgingMaterial> = {};
    for (const e of edgingMaterials) {
      map[e.id] = e;
    }
    return map;
  }, [edgingMaterials]);

  const savePanelRef = useRef<(keepOpen: boolean) => void>(() => {});

  const hasPendingGrainConfirm = Boolean(
    materials.find((m) => m.id === materialId)?.needsGrainConfirmation
  );

  useEffect(() => {
    if (!isOpen || reopening) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (
        selectorTarget ||
        showPanelDefaultsModal ||
        groovesHolesOpen ||
        showTagsModal ||
        hasPendingGrainConfirm
      ) {
        return;
      }
      const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter';
      if (!isEnter || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      savePanelRef.current(Boolean(e.shiftKey));
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [
    isOpen,
    reopening,
    selectorTarget,
    showPanelDefaultsModal,
    groovesHolesOpen,
    showTagsModal,
    hasPendingGrainConfirm,
  ]);

  if (!isOpen || reopening) return null;

  const lengthInches = Math.max(0, parseDimension(lengthText, unit) ?? 0);
  const widthInches = Math.max(0, parseDimension(widthText, unit) ?? 0);
  const longExpInches = parseDimension(longExpText, unit) ?? 0;
  const shortExpInches = parseDimension(shortExpText, unit) ?? 0;

  const isLengthInvalid = lengthInches <= 0;
  const isWidthInvalid = widthInches <= 0;
  const isMaterialInvalid = !materialId;

  const selectedMaterial = materials.find((m) => m.id === materialId);

  const eL1 = edging.length1 ? edgingMap[edging.length1] : undefined;
  const eL2 = edging.length2 ? edgingMap[edging.length2] : undefined;
  const eW1 = edging.width1 ? edgingMap[edging.width1] : undefined;
  const eW2 = edging.width2 ? edgingMap[edging.width2] : undefined;

  const tL1 = eL1?.thickness ?? 0;
  const tL2 = eL2?.thickness ?? 0;
  const tW1 = eW1?.thickness ?? 0;
  const tW2 = eW2?.thickness ?? 0;

  const effectiveSubtract =
    includeEdgingOverride === 'include'
      ? true
      : includeEdgingOverride === 'exclude'
        ? false
        : settings.subtractEdgingFromCutSize;

  const innerLength = effectiveSubtract
    ? Math.max(0, lengthInches - (showEdging ? tW1 + tW2 : 0) + longExpInches)
    : Math.max(0, lengthInches + longExpInches);
  const innerWidth = effectiveSubtract
    ? Math.max(0, widthInches - (showEdging ? tL1 + tL2 : 0) + shortExpInches)
    : Math.max(0, widthInches + shortExpInches);
  const outerLength = effectiveSubtract
    ? Math.max(0, lengthInches)
    : innerLength > 0
      ? innerLength + (showEdging ? tW1 + tW2 : 0)
      : 0;
  const outerWidth = effectiveSubtract
    ? Math.max(0, widthInches)
    : innerWidth > 0
      ? innerWidth + (showEdging ? tL1 + tL2 : 0)
      : 0;

  const maxSheetText = selectedMaterial
    ? `${formatDimension(selectedMaterial.length, unit, true)} x ${formatDimension(
        selectedMaterial.width,
        unit,
        true
      )} x ${formatDimension(selectedMaterial.thickness, unit, true)}`
    : '0 x 0 x 0';

  const handleEdgedAllRound = () => {
    setSelectorTarget({ type: 'edging', context: 'Edged All Round' });
  };

  const handleNoEdging = () => {
    setEdging({});
  };

  const buildPanelPayload = (): PanelItem | null => {
    if (lengthInches <= 0 || widthInches <= 0) {
      setValidationError('Length and Width must be greater than zero.');
      return null;
    }
    const minLen = settings.panelDefaults?.smallestAllowedLength ?? 0;
    const minWid = settings.panelDefaults?.smallestAllowedWidth ?? 0;
    if (minLen > 0 && lengthInches < minLen) {
      setValidationError(`Length is below minimum allowed (${formatDimension(minLen, unit, true)}).`);
      return null;
    }
    if (minWid > 0 && widthInches < minWid) {
      setValidationError(`Width is below minimum allowed (${formatDimension(minWid, unit, true)}).`);
      return null;
    }
    const finalMaterialId = materialId;
    if (!finalMaterialId) {
      setValidationError('Please select a Sheet Material.');
      return null;
    }
    setValidationError(null);
    const derivedGrain: GrainDirection =
      rotationMode === 'always_allow'
        ? 'none'
        : rotationMode === 'force_rotated'
          ? 'width'
          : grain;
    const assignedGroup = groups.find((g) => g.id === groupId);

    return {
      id: editingPanel
        ? editingPanel.id
        : `panel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'Panel',
      groupTag: groupTag.trim() || assignedGroup?.name || '',
      groupId: groupId || undefined,
      materialId: finalMaterialId,
      length: lengthInches,
      width: widthInches,
      quantity: Math.max(1, quantity),
      grain: derivedGrain,
      rotationMode,
      edging: { ...edging },
      includeEdgingThicknessOverride: includeEdgingOverride,
      longExpansion: longExpInches,
      shortExpansion: shortExpInches,
      holes: { ...holes, enabled: showHoles || holesList.length > 0 },
      holesList,
      grooving: { ...grooving, enabled: showGrooving || groovesList.length > 0 },
      groovesList,
      enabled: editingPanel ? editingPanel.enabled : true,
      notes: notes.trim(),
      note2: note2.trim() || undefined,
      note3: note3.trim() || undefined,
      note4: note4.trim() || undefined,
      reportTags: reportTags.trim() || undefined,
      materialTag: materialTag.trim() || undefined,
      edgingLength1Tag: edgingLength1Tag.trim() || undefined,
      edgingLength2Tag: edgingLength2Tag.trim() || undefined,
      edgingWidth1Tag: edgingWidth1Tag.trim() || undefined,
      edgingWidth2Tag: edgingWidth2Tag.trim() || undefined,
    };
  };

  const savePanel = (keepOpen: boolean) => {
    const payload = buildPanelPayload();
    if (!payload) return;

    if (name.trim()) {
      setNameHistory(recordPanelNameHistory(name.trim()));
    }
    setNameDropdownOpen(false);
    setNameHighlightIdx(-1);

    if (editingPanel) {
      setPanels((prev) => prev.map((p) => (p.id === editingPanel.id ? payload : p)));
      onClose();
    } else {
      setPanels((prev) => [...prev, payload]);
      if (keepOpen) {
        // Close and immediately reopen a fresh Add New Panel window with Quantity reset to 1,
        // while keeping memory of Name, Length, Width, Material, Edging, Grooves, Holes, and Notes.
        setQuantity(1);
        setLengthText(formatDimension(lengthInches, unit, true));
        setWidthText(formatDimension(widthInches, unit, true));
        const ts = Date.now();
        setGroovesList((prev) => prev.map((g, idx) => ({ ...g, id: `grv-${ts}-${idx}` })));
        setHolesList((prev) => prev.map((h, idx) => ({ ...h, id: `hol-${ts}-${idx}` })));
        setReopening(true);
        if (reopenTimerRef.current !== null) {
          window.clearTimeout(reopenTimerRef.current);
        }
        reopenTimerRef.current = window.setTimeout(() => {
          reopenTimerRef.current = null;
          setReopening(false);
          window.setTimeout(() => {
            nameInputRef.current?.focus();
            nameInputRef.current?.select();
          }, 20);
        }, 70);
      } else {
        onClose();
      }
    }
  };

  savePanelRef.current = savePanel;

  const handleGlobalKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (selectorTarget) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
  };

  return (
    <div
      onKeyDown={handleGlobalKeyDown}
      className="fixed inset-0 z-50 flex items-center justify-center bg-transparent pointer-events-auto select-none"
    >
      {/* Dialog Frame — matched 1:1 to Original MaxCut measured proportions (73.9% w x 86.4% h) */}
      <div className="w-[clamp(740px,74vw,1120px)] h-[clamp(580px,86vh,760px)] max-w-[94vw] max-h-[90vh] flex flex-col rounded-[8px] border border-[#a8a8a8] bg-[#f0f0f0] text-[#111] shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] overflow-hidden font-sans text-[11px]">
        {/* Classic Windows Dialog Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            {editingPanel ? (
              <Info className="w-3.5 h-3.5 text-white fill-[#0078d7]" />
            ) : (
              <PlusCircle className="w-3.5 h-3.5 text-[#389810] fill-[#dcfce7]" />
            )}
            <span className="text-[11px] text-[#222]">
              {editingPanel ? 'Edit Panel' : 'Add New Panel'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Gray Header Banner */}
        <div className="flex items-center justify-between bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] shrink-0">
          <div>
            <h2 className="text-[20px] font-normal text-[#111] leading-tight">
              {editingPanel ? 'Edit Panel' : 'Add New Panel'}
            </h2>
            <p className="text-[11px] text-[#222]">
              Fill in the details below to add a new item to your job.
            </p>
          </div>
          <HelpCircle className="w-5 h-5 text-[#1765a6] fill-[#1765a6]/15 cursor-pointer" />
        </div>

        {/* Main Dialog Content Grid */}
        <div className="px-4 py-3 grid grid-cols-12 gap-4 bg-[#f0f0f0] flex-1 overflow-y-auto">
          {/* Left Form Column (8 cols) */}
          <div className="col-span-8 space-y-[6px]">
            {/* Name */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">Name</label>
              <div className="relative col-span-9">
                {showModalShortcuts && (
                  <span className="pointer-events-none absolute -top-2.5 left-0.5 z-40 whitespace-nowrap rounded-[2px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                    Enter
                  </span>
                )}
                <input
                  ref={nameInputRef}
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setName(nextVal);
                    setNameDropdownOpen(nextVal.trim().length > 0);
                    setNameHighlightIdx(-1);
                  }}
                  onBlur={() => {
                    setNameDropdownOpen(false);
                    setNameHighlightIdx(-1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      if (nameSuggestions.length > 0) {
                        e.preventDefault();
                        setNameDropdownOpen(true);
                        setNameHighlightIdx((prev) =>
                          prev < nameSuggestions.length - 1 ? prev + 1 : 0
                        );
                      }
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      if (nameDropdownOpen && nameSuggestions.length > 0) {
                        e.preventDefault();
                        setNameHighlightIdx((prev) =>
                          prev > 0 ? prev - 1 : nameSuggestions.length - 1
                        );
                      }
                      return;
                    }
                    if (e.key === 'Escape' && nameDropdownOpen) {
                      e.preventDefault();
                      e.stopPropagation();
                      setNameDropdownOpen(false);
                      setNameHighlightIdx(-1);
                      return;
                    }
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (
                        nameDropdownOpen &&
                        nameHighlightIdx >= 0 &&
                        nameSuggestions[nameHighlightIdx]
                      ) {
                        setName(nameSuggestions[nameHighlightIdx]);
                        setNameDropdownOpen(false);
                        setNameHighlightIdx(-1);
                        return;
                      }
                      setNameDropdownOpen(false);
                      focusField(lengthInputRef);
                    }
                  }}
                  className="w-full h-[21px] border border-[#0078d7] bg-white px-1.5 text-[11px] text-[#111] focus:outline-none"
                />
                {nameDropdownOpen && nameSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8c8c8c] border-t-0 shadow-[0_3px_8px_rgba(0,0,0,0.16)] max-h-[210px] overflow-y-auto">
                    {nameSuggestions.map((entry, idx) => {
                      const isHighlighted = idx === nameHighlightIdx;
                      return (
                        <div
                          key={entry}
                          onMouseEnter={() => setNameHighlightIdx(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setName(entry);
                            setNameDropdownOpen(false);
                            setNameHighlightIdx(-1);
                          }}
                          className={`h-[29px] px-2 flex items-center justify-between text-[12px] text-[#111] cursor-pointer ${
                            isHighlighted
                              ? 'bg-[#e5f3fb] border border-[#70c0e7]'
                              : 'border border-transparent hover:bg-[#e5f3fb] hover:border-[#70c0e7]'
                          }`}
                        >
                          <span className="truncate pr-2">{entry}</span>
                          <button
                            type="button"
                            tabIndex={-1}
                            title="Remove from history"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const next = removePanelNameHistory(entry);
                              setNameHistory(next);
                              setNameHighlightIdx((prev) =>
                                prev >= next.length ? next.length - 1 : prev
                              );
                            }}
                            className="w-[18px] h-[18px] shrink-0 bg-[#dedede] hover:bg-[#e81123] hover:text-white border border-[#7a7a7a] hover:border-[#b91c1c] rounded-[1px] text-[11px] leading-none text-[#111] flex items-center justify-center cursor-pointer"
                          >
                            x
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Length */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">Length</label>
              <div className="col-span-9">
                <input
                  ref={lengthInputRef}
                  type="text"
                  value={lengthText}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setLengthText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseDimension(lengthText, unit);
                    setLengthText(formatDimension(parsed ?? 0, unit, true));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const parsed = parseDimension(lengthText, unit);
                      setLengthText(formatDimension(parsed ?? 0, unit, true));
                      focusField(widthInputRef);
                    }
                  }}
                  className={`w-full h-[21px] border border-[#7a7a7a] px-1.5 text-[11px] focus:outline-none ${
                    isLengthInvalid
                      ? 'bg-[#ff0000] text-[#111]'
                      : 'bg-white text-[#111]'
                  }`}
                />
              </div>
            </div>

            {/* Width */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">Width</label>
              <div className="col-span-9">
                <input
                  ref={widthInputRef}
                  type="text"
                  value={widthText}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setWidthText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseDimension(widthText, unit);
                    setWidthText(formatDimension(parsed ?? 0, unit, true));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const parsed = parseDimension(widthText, unit);
                      setWidthText(formatDimension(parsed ?? 0, unit, true));
                      focusField(qtyInputRef);
                    }
                  }}
                  className={`w-full h-[21px] border border-[#7a7a7a] px-1.5 text-[11px] focus:outline-none ${
                    isWidthInvalid
                      ? 'bg-[#ff0000] text-[#111]'
                      : 'bg-white text-[#111]'
                  }`}
                />
              </div>
            </div>

            {/* Quantity */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">Quantity</label>
              <div className="col-span-9">
                <input
                  ref={qtyInputRef}
                  type="number"
                  min={1}
                  value={quantity}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      focusField(materialInputRef);
                    }
                  }}
                  className="w-full h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                />
              </div>
            </div>

            {/* Panel Material (Editable Autocomplete + [...] Selector) */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">
                Panel Material
              </label>
              <div className="col-span-9 flex items-center">
                <AutocompleteMaterialInput
                  items={materials}
                  selectedId={materialId}
                  onSelectId={(id) => setMaterialId(id)}
                  onAdvanceNext={() =>
                    focusField(
                      showEdging
                        ? edgeL1Ref
                        : showHoles
                          ? holeL1Ref
                          : showGrooving
                            ? grooveL1Ref
                            : longExpInputRef
                    )
                  }
                  onOpenSelector={() => setSelectorTarget({ type: 'sheet' })}
                  onAddNewMaterial={() => onOpenMaterialsManager('sheets')}
                  inputRef={materialInputRef}
                  allowEmpty={false}
                  isInvalid={isMaterialInvalid}
                  openOnEmptyFocus={true}
                  title="Select Sheet Material"
                />
              </div>
            </div>

            {/* Edging / Holes / Grooving Columns Header */}
            {(showEdging || showHoles || showGrooving) && (() => {
              const colsCount =
                (showEdging ? 1 : 0) + (showHoles ? 1 : 0) + (showGrooving ? 1 : 0);
              const gridColsStyle = {
                gridTemplateColumns: [
                  showEdging ? '1.35fr' : null,
                  showHoles ? '1fr' : null,
                  showGrooving ? '1fr' : null,
                ]
                  .filter(Boolean)
                  .join(' '),
              };
              const formatHoleSummary = (edgeKey: 'length1' | 'length2' | 'width1' | 'width2') => {
                const edgeHoles = holesList.filter((h) => h.edge === edgeKey);
                if (edgeHoles.length === 0) return '';
                const dia = formatDimension(edgeHoles[0].diameter, unit, true);
                return edgeHoles.length === 1 ? `1 hole (Ø${dia})` : `${edgeHoles.length} holes (Ø${dia})`;
              };
              const formatGrooveSummary = (edgeKey: 'length1' | 'length2' | 'width1' | 'width2') => {
                const edgeGrooves = groovesList.filter((g) => g.edge === edgeKey);
                if (edgeGrooves.length === 0) return '';
                const w = formatDimension(edgeGrooves[0].width, unit, true);
                const d = formatDimension(edgeGrooves[0].depth, unit, true);
                return edgeGrooves.length === 1 ? `${w} x ${d}` : `${edgeGrooves.length} grooves`;
              };
              return (
                <>
                  <div className="grid grid-cols-12 items-center gap-2 pt-0.5">
                    <div className="col-span-3" />
                    <div className="col-span-9 grid gap-2" style={gridColsStyle}>
                      {showEdging && (
                        <div className="flex items-center gap-1 text-[#111]">
                          <span>Edging</span>
                          <HelpCircle className="w-3.5 h-3.5 text-[#1765a6] fill-[#1765a6]/15" />
                        </div>
                      )}
                      {showHoles && (
                        <div className="flex items-center gap-1 text-[#111]">
                          <span>Holes</span>
                          <HelpCircle className="w-3.5 h-3.5 text-[#1765a6] fill-[#1765a6]/15" />
                        </div>
                      )}
                      {showGrooving && (
                        <div className="flex items-center gap-1 text-[#111]">
                          <span>Grooving</span>
                          <HelpCircle className="w-3.5 h-3.5 text-[#1765a6] fill-[#1765a6]/15" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Length 1, Length 2, Width 1, Width 2 */}
                  {(
                    [
                      ['length1', 'Length 1', edgeL1Ref, edgeL2Ref, holeL1Ref, holeL2Ref, grooveL1Ref, grooveL2Ref],
                      ['length2', 'Length 2', edgeL2Ref, edgeW1Ref, holeL2Ref, holeW1Ref, grooveL2Ref, grooveW1Ref],
                      ['width1', 'Width 1', edgeW1Ref, edgeW2Ref, holeW1Ref, holeW2Ref, grooveW1Ref, grooveW2Ref],
                      [
                        'width2',
                        'Width 2',
                        edgeW2Ref,
                        showHoles ? holeL1Ref : showGrooving ? grooveL1Ref : longExpInputRef,
                        holeW2Ref,
                        showGrooving ? grooveL1Ref : longExpInputRef,
                        grooveW2Ref,
                        longExpInputRef,
                      ],
                    ] as const
                  ).map(([edgeKey, label, currentRef, nextRef, holeRef, nextHoleRef, grooveRef, nextGrooveRef]) => (
                    <div key={edgeKey} className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-3 text-right text-[#111]">{label}</label>
                      <div className="col-span-9 grid gap-2 items-center" style={gridColsStyle}>
                        {showEdging && (
                          <div className="flex items-center min-w-0">
                            <AutocompleteMaterialInput
                              items={edgingMaterials}
                              selectedId={edging[edgeKey] || ''}
                              onSelectId={(id) =>
                                setEdging((prev) => ({
                                  ...prev,
                                  [edgeKey]: id || undefined,
                                }))
                              }
                              onAdvanceNext={() => focusField(nextRef)}
                              onOpenSelector={() =>
                                setSelectorTarget({ type: 'edging', edgeKey })
                              }
                              inputRef={currentRef}
                              allowEmpty={true}
                              openOnEmptyFocus={false}
                              autoOpenDropdown={false}
                              title={`Select ${label} Edging`}
                            />
                          </div>
                        )}
                        {showHoles && (
                          <div className="flex items-center gap-1 min-w-0">
                            <input
                              ref={holeRef}
                              type="text"
                              readOnly
                              value={formatHoleSummary(edgeKey)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  focusField(nextHoleRef);
                                }
                              }}
                              onClick={() => {
                                setGroovesHolesTab('holes');
                                setGroovesHolesOpen(true);
                              }}
                              className="flex-1 min-w-0 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] cursor-pointer focus:border-[#0078d7] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setGroovesHolesTab('holes');
                                setGroovesHolesOpen(true);
                              }}
                              title={`Add / Edit Holes on ${label}`}
                              className="w-[21px] h-[21px] shrink-0 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] text-[12px] leading-none flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        )}
                        {showGrooving && (
                          <div className="flex items-center gap-1 min-w-0">
                            <input
                              ref={grooveRef}
                              type="text"
                              readOnly
                              value={formatGrooveSummary(edgeKey)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  focusField(nextGrooveRef);
                                }
                              }}
                              onClick={() => {
                                setGroovesHolesTab('grooves');
                                setGroovesHolesOpen(true);
                              }}
                              className="flex-1 min-w-0 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] cursor-pointer focus:border-[#0078d7] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setGroovesHolesTab('grooves');
                                setGroovesHolesOpen(true);
                              }}
                              title={`Add / Edit Grooving on ${label}`}
                              className="w-[21px] h-[21px] shrink-0 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] text-[12px] leading-none flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Edged All Round / No Edging */}
                  {showEdging && (
                    <div className="grid grid-cols-12 items-center gap-2 pt-0.5">
                      <div className="col-span-3" />
                      <div className={colsCount === 1 ? 'col-span-9 grid grid-cols-2 gap-2' : 'col-span-9 flex items-center gap-1.5'}>
                          <button
                            type="button"
                            onClick={handleEdgedAllRound}
                            className="relative h-[22px] px-2.5 whitespace-nowrap border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
                          >
                            {showModalShortcuts && (
                              <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-[3px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                                Alt+A
                              </span>
                            )}
                            Edged All Round
                          </button>
                          <button
                            type="button"
                            onClick={handleNoEdging}
                            className="relative h-[22px] px-2.5 whitespace-nowrap border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
                          >
                            {showModalShortcuts && (
                              <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-[3px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                                Alt+N
                              </span>
                            )}
                            No Edging
                          </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {/* Long Expansion (Single-line label!) */}
            <div className="grid grid-cols-12 items-center gap-2 pt-0.5">
              <label className="col-span-3 flex items-center justify-end gap-1 text-right text-[#111] whitespace-nowrap">
                <span>Long Expansion</span>
                <HelpCircle className="w-3.5 h-3.5 text-[#1765a6] fill-[#1765a6]/15 shrink-0" />
              </label>
              <div className="col-span-9">
                <input
                  ref={longExpInputRef}
                  type="text"
                  value={longExpText}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setLongExpText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseDimension(longExpText, unit);
                    setLongExpText(formatDimension(parsed ?? 0, unit, true));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const parsed = parseDimension(longExpText, unit);
                      setLongExpText(formatDimension(parsed ?? 0, unit, true));
                      focusField(shortExpInputRef);
                    }
                  }}
                  className="w-full h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                />
              </div>
            </div>

            {/* Short Expansion (Single-line label!) */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 flex items-center justify-end gap-1 text-right text-[#111] whitespace-nowrap">
                <span>Short Expansion</span>
                <HelpCircle className="w-3.5 h-3.5 text-[#1765a6] fill-[#1765a6]/15 shrink-0" />
              </label>
              <div className="col-span-9">
                <input
                  ref={shortExpInputRef}
                  type="text"
                  value={shortExpText}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setShortExpText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseDimension(shortExpText, unit);
                    setShortExpText(formatDimension(parsed ?? 0, unit, true));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const parsed = parseDimension(shortExpText, unit);
                      setShortExpText(formatDimension(parsed ?? 0, unit, true));
                      focusField(notesInputRef);
                    }
                  }}
                  className="w-full h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-3 text-right text-[#111]">Notes</label>
              <div className="col-span-9">
                <input
                  ref={notesInputRef}
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      savePanel(false);
                    }
                  }}
                  className="w-full h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                />
              </div>
            </div>

            {validationError && (
              <div className="px-2 py-1 bg-[#fee2e2] border border-[#dc2626] text-[#991b1b] text-[11px] rounded-[2px]">
                {validationError}
              </div>
            )}
          </div>

          {/* Right Preview & Options Column (4 cols) */}
          <div className="col-span-4 flex flex-col justify-between">
            <div>
              {/* Gray Panel Visual Preview Box (Matches Screenshot 1) */}
              <div className="bg-[#cccccc] border border-white rounded-[2px] px-2 pt-2 pb-1.5 flex flex-col items-center">
                {(() => {
                  const hasL1 = Boolean(showEdging && eL1);
                  const hasL2 = Boolean(showEdging && eL2);
                  const hasW1 = Boolean(showEdging && eW1);
                  const hasW2 = Boolean(showEdging && eW2);

                  // Core brown panel coordinates: x=70..146 (w=76), y=34..146 (h=112)
                  const pX = 70;
                  const pY = 34;
                  const pW = 76;
                  const pH = 112;
                  const stripThick = 7;

                  // Bracket bounds expand to include any attached edging strips!
                  const bracketLeftX = hasL1 ? pX - stripThick : pX;
                  const bracketRightX = hasL2 ? pX + pW + stripThick : pX + pW;
                  const bracketTopY = hasW1 ? pY - stripThick : pY;
                  const bracketBottomY = hasW2 ? pY + pH + stripThick : pY + pH;

                  return (
                      <svg viewBox="0 0 210 184" className="w-[clamp(200px,18vw,280px)] h-auto aspect-[210/184]">
                      <defs>
                        <linearGradient
                          id="grainArrowGrad"
                          x1="0%"
                          y1="0%"
                          x2="100%"
                          y2="0%"
                        >
                          <stop offset="0%" stopColor="#d95b00" />
                          <stop offset="50%" stopColor="#ff9442" />
                          <stop offset="100%" stopColor="#9e3a00" />
                        </linearGradient>
                      </defs>

                      {/* Top Dimension Bracket (Overall Width including L1+L2 edging) */}
                      <line
                        x1={bracketLeftX}
                        y1={17}
                        x2={bracketLeftX}
                        y2={25}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <line
                        x1={bracketRightX}
                        y1={17}
                        x2={bracketRightX}
                        y2={25}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <line
                        x1={bracketLeftX}
                        y1={17}
                        x2={bracketRightX}
                        y2={17}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <text
                        x={(bracketLeftX + bracketRightX) / 2}
                        y={13}
                        textAnchor="middle"
                        fill="#111"
                        fontSize="9.5"
                        fontFamily="sans-serif"
                      >
                        {formatDimension(outerWidth, unit, true)}
                      </text>

                      {/* Left Dimension Bracket (Overall Length including W1+W2 edging) */}
                      <line
                        x1={42}
                        y1={bracketTopY}
                        x2={50}
                        y2={bracketTopY}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <line
                        x1={42}
                        y1={bracketBottomY}
                        x2={50}
                        y2={bracketBottomY}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <line
                        x1={42}
                        y1={bracketTopY}
                        x2={42}
                        y2={bracketBottomY}
                        stroke="#444"
                        strokeWidth="0.9"
                      />
                      <text
                        x={34}
                        y={(bracketTopY + bracketBottomY) / 2}
                        textAnchor="middle"
                        fill="#111"
                        fontSize="9.5"
                        fontFamily="sans-serif"
                        transform={`rotate(-90, 34, ${(bracketTopY + bracketBottomY) / 2})`}
                      >
                        {formatDimension(outerLength, unit, true)}
                      </text>

                      {/* Main Brown Panel Rectangle (#b84a00) */}
                      <rect
                        x={pX}
                        y={pY}
                        width={pW}
                        height={pH}
                        fill="#b84a00"
                        stroke="#000000"
                        strokeWidth="1"
                      />

                      {/* Left Edging Strip (Length 1) — Yellow Strip + Top-to-Bottom Vertical Label */}
                      {hasL1 && eL1 && (
                        <>
                          <rect
                            x={pX - stripThick}
                            y={pY}
                            width={stripThick}
                            height={pH}
                            fill="#ffff80"
                            stroke="#000000"
                            strokeWidth="0.9"
                          />
                          <text
                            x={pX - stripThick - 7}
                            y={pY + pH / 2}
                            textAnchor="middle"
                            fill="#111"
                            fontSize="8.5"
                            fontFamily="sans-serif"
                            transform={`rotate(90, ${pX - stripThick - 7}, ${pY + pH / 2})`}
                          >
                            {eL1.name} {formatDimension(eL1.thickness, unit, true)}
                          </text>
                        </>
                      )}

                      {/* Right Edging Strip (Length 2) — Yellow Strip + Top-to-Bottom Vertical Label */}
                      {hasL2 && eL2 && (
                        <>
                          <rect
                            x={pX + pW}
                            y={pY}
                            width={stripThick}
                            height={pH}
                            fill="#ffff80"
                            stroke="#000000"
                            strokeWidth="0.9"
                          />
                          <text
                            x={pX + pW + stripThick + 7}
                            y={pY + pH / 2}
                            textAnchor="middle"
                            fill="#111"
                            fontSize="8.5"
                            fontFamily="sans-serif"
                            transform={`rotate(90, ${pX + pW + stripThick + 7}, ${
                              pY + pH / 2
                            })`}
                          >
                            {eL2.name} {formatDimension(eL2.thickness, unit, true)}
                          </text>
                        </>
                      )}

                      {/* Top Edging Strip (Width 1) */}
                      {hasW1 && eW1 && (
                        <rect
                          x={pX}
                          y={pY - stripThick}
                          width={pW}
                          height={stripThick}
                          fill="#ffff80"
                          stroke="#000000"
                          strokeWidth="0.9"
                        />
                      )}

                      {/* Bottom Edging Strip (Width 2) */}
                      {hasW2 && eW2 && (
                        <rect
                          x={pX}
                          y={pY + pH}
                          width={pW}
                          height={stripThick}
                          fill="#ffff80"
                          stroke="#000000"
                          strokeWidth="0.9"
                        />
                      )}

                      {/* Hinge Holes Preview */}
                      {showHoles && (
                        <>
                          <circle
                            cx={pX + 10}
                            cy={pY + 22}
                            r="4"
                            fill="#e5e5e5"
                            stroke="#222"
                            strokeWidth="0.8"
                          />
                          <circle
                            cx={pX + 10}
                            cy={pY + pH - 22}
                            r="4"
                            fill="#e5e5e5"
                            stroke="#222"
                            strokeWidth="0.8"
                          />
                        </>
                      )}

                      {/* Grooving Preview */}
                      {showGrooving && (
                        <rect
                          x={pX + pW - 12}
                          y={pY}
                          width="3.5"
                          height={pH}
                          fill="#7c2d12"
                          stroke="#222"
                          strokeWidth="0.5"
                        />
                      )}

                      {/* Inner Cut Dimension Labels (matching Screenshot 1) */}
                      <text
                        x={pX + pW - 10}
                        y={pY + pH / 2}
                        textAnchor="middle"
                        fill="#111"
                        fontSize="9.5"
                        fontFamily="sans-serif"
                        transform={`rotate(-90, ${pX + pW - 10}, ${pY + pH / 2})`}
                      >
                        {formatDimension(innerLength, unit, true)}
                      </text>
                      <text
                        x={pX + pW / 2}
                        y={pY + pH - 10}
                        textAnchor="middle"
                        fill="#111"
                        fontSize="9.5"
                        fontFamily="sans-serif"
                      >
                        {formatDimension(innerWidth, unit, true)}
                      </text>

                      {/* Authentic MaxCut Grain Direction Emblem (bottom-right below panel) */}
                      {selectedMaterial && (
                        <image
                          href={
                            grain === 'none' ||
                            rotationMode === 'always_allow' ||
                            (!selectedMaterial.hasGrain && rotationMode === 'allow_when_no_grain')
                              ? '/icons/maxcut/grainanydirection.png'
                              : grain === 'width' || rotationMode === 'force_rotated'
                                ? '/icons/maxcut/grain_follows_panel_width_50x50.png'
                                : '/icons/maxcut/grainupdown.png'
                          }
                          x={160}
                          y={144}
                          width={38}
                          height={38}
                        />
                      )}
                    </svg>
                  );
                })()}

                <div className="text-[11px] text-[#111] mt-0.5">
                  Max Sheet Size : {maxSheetText}
                </div>
              </div>

              {/* Advanced & Panel Material Tags Buttons (Matches Original MaxCut) */}
              <div className="mt-2 space-y-1">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(true)}
                  className="w-full h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
                >
                  Advanced
                </button>
                <button
                  type="button"
                  onClick={() => setShowTagsModal(true)}
                  className="w-full h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
                >
                  Panel Material Tags
                </button>
                {(showGrooving || showHoles) && (
                  <div className="grid grid-cols-2 gap-1 pt-0.5">
                    {showGrooving && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroovesHolesTab('grooves');
                          setGroovesHolesOpen(true);
                        }}
                        className="h-[21px] border border-[#15803d] bg-[#f0fdf4] hover:bg-[#dcfce7] text-[10px] text-[#14532d] cursor-pointer font-medium truncate px-1"
                      >
                        Grooves ({groovesList.length})
                      </button>
                    )}
                    {showHoles && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroovesHolesTab('holes');
                          setGroovesHolesOpen(true);
                        }}
                        className="h-[21px] border border-[#6d28d9] bg-[#f5f3ff] hover:bg-[#ede9fe] text-[10px] text-[#4c1d95] cursor-pointer font-medium truncate px-1"
                      >
                        Holes ({holesList.length})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Checkboxes aligned right */}
              <div className="mt-2 flex flex-col items-end space-y-1 pr-0.5 text-[11px] text-[#111]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <span>Show Edging</span>
                  <input
                    type="checkbox"
                    checked={showEdging}
                    onChange={(e) => setShowEdging(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#0078d7]"
                  />
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <span>Show Holes</span>
                  <input
                    type="checkbox"
                    checked={showHoles}
                    onChange={(e) => setShowHoles(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#0078d7]"
                  />
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <span>Show Grooving</span>
                  <input
                    type="checkbox"
                    checked={showGrooving}
                    onChange={(e) => setShowGrooving(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#0078d7]"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Bottom Footer Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#f0f0f0] shrink-0">
          <div className="flex items-center gap-2">
            {/* Footer Keyboard Icon */}
            <button
              type="button"
              onClick={() => setShowModalShortcuts((v) => !v)}
              title="Show / Hide Keyboard Shortcuts"
              className={`px-1.5 py-0.5 border flex items-center justify-center cursor-pointer ${
                showModalShortcuts
                  ? 'border-[#c48414] bg-[#ffe799]'
                  : 'border-transparent hover:border-[#0078d7] hover:bg-[#e5f3ff]'
              }`}
            >
              <svg viewBox="0 0 18 12" className="w-[15px] h-[10px]">
                <rect x="0.5" y="0.5" width="17" height="11" rx="1" fill="#3a3a3a" stroke="#1f1f1f" strokeWidth="1" />
                <rect x="2" y="2" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="5" y="2" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="8" y="2" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="11" y="2" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="14" y="2" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="2" y="5" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="5" y="5" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="8" y="5" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="11" y="5" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="14" y="5" width="2" height="1.8" fill="#e8e8e8" />
                <rect x="2" y="8" width="2.5" height="1.8" fill="#e8e8e8" />
                <rect x="5.5" y="8" width="7" height="1.8" fill="#e8e8e8" />
                <rect x="13.5" y="8" width="2.5" height="1.8" fill="#e8e8e8" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowPanelDefaultsModal(true)}
              className="text-[11px] text-[#0000ee] underline hover:text-[#0000aa] cursor-pointer"
            >
              Set default panel settings
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!editingPanel && (
              <button
                type="button"
                onClick={() => savePanel(true)}
                className="relative w-[88px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
              >
                {showModalShortcuts && (
                  <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-[2px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                    Ctrl+Shift+Enter
                  </span>
                )}
                Add Another
              </button>
            )}
            <button
              type="button"
              onClick={() => savePanel(false)}
              className="relative w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[11px] text-[#111] cursor-pointer"
            >
              {showModalShortcuts && (
                <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-[2px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                  Ctrl+Enter
                </span>
              )}
              {editingPanel ? 'Save' : 'Add'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="relative w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
            >
              {showModalShortcuts && (
                <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-40 whitespace-nowrap rounded-[2px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
                  Esc
                </span>
              )}
              Cancel
            </button>
          </div>
        </div>
      </div>

      {/* Panel Advanced Details Modal (Matches Original MaxCut) */}
      {showAdvanced && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/25 select-none"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setShowAdvanced(false);
            }
          }}
        >
          <div className="w-[clamp(560px,55vw,820px)] max-w-[94vw] max-h-[90vh] rounded-[4px] border border-[#707070] bg-[#f0f0f0] shadow-[0_10px_32px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden text-[11px] text-[#111]">
            {/* Title Bar */}
            <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#dcdcdc] shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-3.5 rounded-[2px] bg-[#111]" />
                <span className="text-[11px] text-[#222]">Panel</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvanced(false)}
                className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Banner */}
            <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] shrink-0">
              <h2 className="text-[20px] font-normal text-[#111] leading-tight">
                Panel Advanced Details
              </h2>
            </div>

            {/* Body */}
            <div
              className="p-4 space-y-2.5 overflow-visible"
              onClick={() => {
                setAdvRotationOpen(false);
                setAdvEdgingOpen(false);
              }}
            >
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Optimizer Panel Rotation
                </label>
                <div className="col-span-9 relative" onClick={(e) => e.stopPropagation()}>
                  {(() => {
                    const rotOptions: Array<{
                      value: PanelRotationMode;
                      title: string;
                      desc: string;
                      icon: string;
                    }> = [
                      {
                        value: 'never_rotate',
                        title: 'Never Rotate',
                        desc: 'The length of the panel follows the length of the sheet material',
                        icon: '/icons/maxcut/combopiecenorotate.png',
                      },
                      {
                        value: 'always_allow',
                        title: 'Always Allow Rotation',
                        desc: 'Rotation of the panel is allowed, regardless of the grain direction of the sheet material',
                        icon: '/icons/maxcut/combopiecerotateregardlessofgrain.png',
                      },
                      {
                        value: 'allow_when_no_grain',
                        title: 'Allow Rotation When Sheet Has No Grain',
                        desc: 'Rotation is allowed only if the sheet material has no grain direction',
                        icon: '/icons/maxcut/combopiecerotateifnograin.png',
                      },
                      {
                        value: 'force_rotated',
                        title: 'Force (Always Rotated)',
                        desc: 'The length of the panel follows the width of the sheet material',
                        icon: '/icons/maxcut/combopiecefixedorientationwidthlength.png',
                      },
                    ];
                    const selectedRot =
                      rotOptions.find((o) => o.value === rotationMode) ?? rotOptions[2];
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAdvEdgingOpen(false);
                            setAdvRotationOpen((v) => !v);
                          }}
                          className={`w-full h-[22px] px-1.5 border text-left text-[11px] text-[#111] flex items-center justify-between cursor-pointer ${
                            advRotationOpen
                              ? 'bg-gradient-to-b from-[#ffd385] to-[#f2952c] border-[#c47a1c]'
                              : 'bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] border-[#7a7a7a] hover:border-[#0078d7]'
                          }`}
                        >
                          <span className="truncate">{selectedRot.title}</span>
                          <span className="text-[9px] ml-2 shrink-0">▾</span>
                        </button>
                        {advRotationOpen && (
                          <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8e8f8f] shadow-lg">
                            {rotOptions.map((opt) => {
                              const isSel = opt.value === rotationMode;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setRotationMode(opt.value);
                                    if (opt.value === 'always_allow') setGrain('none');
                                    else if (opt.value === 'force_rotated') setGrain('width');
                                    else setGrain('length');
                                    setAdvRotationOpen(false);
                                  }}
                                  className={`w-full flex items-center gap-3 px-2.5 py-2 text-left cursor-pointer border-b border-[#efefef] last:border-b-0 ${
                                    isSel ? 'bg-[#fff7b2]' : 'bg-white hover:bg-[#fff7b2]'
                                  }`}
                                >
                                  <img
                                    src={opt.icon}
                                    alt=""
                                    className="w-[44px] h-[34px] object-contain shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[12px] text-[#111] leading-tight">
                                      {opt.title}
                                    </div>
                                    <div className="text-[10.5px] text-[#444] leading-snug mt-0.5">
                                      {opt.desc}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Panel Edging Thickness
                </label>
                <div className="col-span-9 relative" onClick={(e) => e.stopPropagation()}>
                  {(() => {
                    const effectiveEdging: 'include' | 'exclude' =
                      includeEdgingOverride === 'default'
                        ? settings.panelDefaults?.panelEdgingThickness === 'Include Edging Thickness'
                          ? 'include'
                          : 'exclude'
                        : includeEdgingOverride;
                    const edgingOptions: Array<{
                      value: 'include' | 'exclude';
                      label: string;
                      icon: string;
                    }> = [
                      {
                        value: 'include',
                        label: 'Include Edging Thickness',
                        icon: '/icons/maxcut/comboedgingincluded.png',
                      },
                      {
                        value: 'exclude',
                        label: 'Exclude Edging Thickness',
                        icon: '/icons/maxcut/comboedgingexcluded.png',
                      },
                    ];
                    const selectedEdging =
                      edgingOptions.find((o) => o.value === effectiveEdging) ?? edgingOptions[1];
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAdvRotationOpen(false);
                            setAdvEdgingOpen((v) => !v);
                          }}
                          className={`w-full h-[22px] px-1.5 border text-left text-[11px] text-[#111] flex items-center justify-between cursor-pointer ${
                            advEdgingOpen
                              ? 'bg-gradient-to-b from-[#ffd385] to-[#f2952c] border-[#c47a1c]'
                              : 'bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] border-[#7a7a7a] hover:border-[#0078d7]'
                          }`}
                        >
                          <span className="truncate">{selectedEdging.label}</span>
                          <span className="text-[9px] ml-2 shrink-0">▾</span>
                        </button>
                        {advEdgingOpen && (
                          <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8e8f8f] shadow-lg">
                            {edgingOptions.map((opt) => {
                              const isSel = opt.value === effectiveEdging;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setIncludeEdgingOverride(opt.value);
                                    setAdvEdgingOpen(false);
                                  }}
                                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-left cursor-pointer border-b border-[#efefef] last:border-b-0 ${
                                    isSel ? 'bg-[#fff7b2]' : 'bg-white hover:bg-[#fff7b2]'
                                  }`}
                                >
                                  <img
                                    src={opt.icon}
                                    alt=""
                                    className="w-[48px] h-[38px] object-contain shrink-0"
                                  />
                                  <span className="text-[12px] text-[#111]">{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-3" />
                <div className="col-span-9">
                  <button
                    type="button"
                    onClick={() => setShowPanelDefaultsModal(true)}
                    className="w-full h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
                  >
                    Set default panel settings
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111]">Note 1</label>
                <div className="col-span-9">
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111]">Note 2</label>
                <div className="col-span-9">
                  <input
                    type="text"
                    value={note2}
                    onChange={(e) => setNote2(e.target.value)}
                    className="w-full h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111]">Note 3</label>
                <div className="col-span-9">
                  <input
                    type="text"
                    value={note3}
                    onChange={(e) => setNote3(e.target.value)}
                    className="w-full h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111]">Note 4</label>
                <div className="col-span-9">
                  <input
                    type="text"
                    value={note4}
                    onChange={(e) => setNote4(e.target.value)}
                    className="w-full h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 flex justify-end bg-[#f0f0f0] shrink-0">
              <button
                type="button"
                onClick={() => setShowAdvanced(false)}
                className="w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Panel Material Tags Modal (Matches Original MaxCut) */}
      {showTagsModal && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/25 select-none"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setShowTagsModal(false);
            }
          }}
        >
          <div className="w-[clamp(560px,55vw,820px)] h-[clamp(380px,62vh,540px)] max-w-[94vw] max-h-[90vh] rounded-[4px] border border-[#707070] bg-[#f0f0f0] shadow-[0_10px_32px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden text-[11px] text-[#111]">
            <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#dcdcdc] shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-3.5 rounded-[2px] bg-[#111]" />
                <span className="text-[11px] text-[#222]">Panel Material Tags</span>
              </div>
              <button
                type="button"
                onClick={() => setShowTagsModal(false)}
                className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] shrink-0">
              <h2 className="text-[20px] font-normal text-[#111] leading-tight">
                Panel Material Tags
              </h2>
            </div>

            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto">
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Material Tag
                </label>
                <div className="col-span-9 flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={materialTag}
                    onChange={(e) => setMaterialTag(e.target.value)}
                    className="flex-1 h-[22px] border border-[#0078d7] bg-white px-1.5 text-[11px] text-[#111] focus:outline-none"
                  />
                  <span
                    title="Material tag allows you to swap materials across a job or library item using tag names."
                    className="text-[14px] font-bold text-[#3b82f6] cursor-help shrink-0 select-none leading-none"
                  >
                    ?
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Edging Length 1 Tag
                </label>
                <div className="col-span-9 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={edgingLength1Tag}
                    onChange={(e) => setEdgingLength1Tag(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                  <span className="w-[10px] shrink-0" />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Edging Length 2 Tag
                </label>
                <div className="col-span-9 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={edgingLength2Tag}
                    onChange={(e) => setEdgingLength2Tag(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                  <span className="w-[10px] shrink-0" />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Edging Width 1 Tag
                </label>
                <div className="col-span-9 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={edgingWidth1Tag}
                    onChange={(e) => setEdgingWidth1Tag(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                  <span className="w-[10px] shrink-0" />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-3 text-right text-[#111] whitespace-nowrap">
                  Edging Width 2 Tag
                </label>
                <div className="col-span-9 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={edgingWidth2Tag}
                    onChange={(e) => setEdgingWidth2Tag(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                  />
                  <span className="w-[10px] shrink-0" />
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 flex justify-end bg-[#f0f0f0] shrink-0">
              <button
                type="button"
                onClick={() => setShowTagsModal(false)}
                className="w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Material Selector Popup Window (Matches Screenshot 1 & Screenshot 2!) */}
      <MaterialSelectorModal
        target={selectorTarget}
        currentSelectedId={
          selectorTarget?.type === 'sheet'
            ? materialId
            : selectorTarget?.type === 'edging' && selectorTarget.context === 'Edged All Round'
            ? edging.length1 || edging.length2 || edging.width1 || edging.width2 || ''
            : selectorTarget?.type === 'edging' && selectorTarget.edgeKey
            ? edging[selectorTarget.edgeKey] || ''
            : ''
        }
        onSelect={(selected) => {
          if (!selectorTarget) return;
          if (selectorTarget.type === 'sheet') {
            setMaterialId(selected);
          } else if (selectorTarget.context === 'Edged All Round') {
            const val = selected || undefined;
            setEdging({
              length1: val,
              length2: val,
              width1: val,
              width2: val,
            });
          } else if (selectorTarget.edgeKey) {
            const key = selectorTarget.edgeKey;
            setEdging((prev) => ({
              ...prev,
              [key]: selected || undefined,
            }));
          }
        }}
        onClose={() => setSelectorTarget(null)}
        onOpenMaterialsManager={(tab) => onOpenMaterialsManager(tab)}
      />

      {/* Panel Defaults Popup Modal */}
      <PanelDefaultsModal
        isOpen={showPanelDefaultsModal}
        onClose={() => setShowPanelDefaultsModal(false)}
      />

      {/* Visual Grooves & Holes Machining Editor */}
      <GroovesHolesModal
        isOpen={groovesHolesOpen}
        initialTab={groovesHolesTab}
        panelLength={lengthInches || 24}
        panelWidth={widthInches || 16}
        unit={unit}
        grooves={groovesList}
        holes={holesList}
        onSave={(nextGrooves, nextHoles) => {
          setGroovesList(nextGrooves);
          setHolesList(nextHoles);
          setShowGrooving(nextGrooves.length > 0);
          setShowHoles(nextHoles.length > 0);
        }}
        onClose={() => setGroovesHolesOpen(false)}
      />

      {/* Confirm Grain Direction when selecting an Odoo-imported board */}
      {selectedMaterial?.needsGrainConfirmation && (
        <BoardGrainConfirmModal
          boards={[selectedMaterial]}
          onConfirm={(choices) => {
            setMaterials((prev) =>
              prev.map((m) =>
                choices[m.id] !== undefined
                  ? { ...m, hasGrain: choices[m.id], needsGrainConfirmation: false }
                  : m
              )
            );
          }}
        />
      )}
    </div>
  );
};
