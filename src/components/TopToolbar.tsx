import React, { useState } from 'react';
import {
  ArrowRightCircle,
  ClipboardPaste,
  Copy,
  Globe,
  Info,
  Keyboard,
  Layers,
  MinusCircle,
  PlusCircle,
  Scissors,
} from 'lucide-react';
import { ActiveTab, useProjectStore } from '../store/useProjectStore';
import { formatDimension } from '../core/units';
import { SettingsDialogMode } from './MaxCutSettingsDialog';
import { MaxCutLogo } from './MaxCutLogo';
import { ReportPrintModalMode } from './ReportPrintModal';

interface TopToolbarProps {
  onOpenMaterialsDialog: (section?: 'sheets' | 'edging' | 'hardware' | 'labour' | 'settings') => void;
  onOpenMaxCutSettings: (mode: SettingsDialogMode, subTab?: string) => void;
  onOpenReportPrintModal: (mode: 'labels' | 'reports', initialTab?: 'single' | 'batch') => void;
  activeReportPrintMode?: ReportPrintModalMode;
  onOpenAddPanel: () => void;
  onOpenAddEdging?: () => void;
  onOpenAddHardware?: () => void;
  onOpenAddLabour?: () => void;
  onOpenAddGroup?: () => void;
  onEditSelectedPanel: () => void;
  onDeleteSelectedPanel: () => void;
  onDuplicateSelectedPanel: () => void;
  onMultiplyDuplicateSelected?: () => void;
  onToggleExcludeSelected?: () => void;
  onMoveSelectedUp?: () => void;
  onMoveSelectedDown?: () => void;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  onMoveOutSelected?: () => void;
  canGroupSelected?: boolean;
  canUngroupSelected?: boolean;
  canMoveOutSelected?: boolean;
  canMoveSelectedUp?: boolean;
  canMoveSelectedDown?: boolean;
  onCutSelectedPanel?: () => void;
  onCopySelectedPanel?: () => void;
  onPastePanel?: () => void;
  onImportCsvClick: () => void;
  onOpenImportInputItemsModal?: () => void;
  onCombineJobClick?: () => void;
  onBackupSettingsClick?: () => void;
  onRestoreBackupClick?: () => void;
  onImportOriginalMaxCut?: () => void;
  onFocusLibraryClick?: () => void;
  onExportCsvClick?: () => void;
  onExportResourceSummaryClick?: () => void;
  onOpenExportInputItemsModal?: () => void;
  onOpenExportLayoutsModal?: () => void;
  onOpenSendToMachineModal?: () => void;
  onRequestNewProject?: () => void;
  onRequestExit?: () => void;
  onCheckForUpdates?: () => void;
  onAbout?: () => void;
  onOpenProjectClick: () => void;
  onOpenRecentFile?: (filePath: string, fileName: string) => void;
  onSaveProjectClick: () => void;
  onSaveAsProjectClick?: () => void;
  onMassChangeMaterial: () => void;
  onMatchGrainClick?: () => void;
  onEditGrainMatchGroup?: () => void;
  onManageGrainMatchGroups?: () => void;
  hasGrainMatchGroup?: boolean;
  hasSelectedPanel: boolean;
  selectedSheetIndex: number;
  onSelectSheetIndex: (idx: number) => void;
  showShortcuts: boolean;
  onToggleShortcuts: () => void;
  onOpenCustomerSelector?: () => void;
  onOpenOdooAddonModal?: () => void;
  onOpenSendToOdooModal?: () => void;
}

export const ShortcutBadge: React.FC<{
  label: string;
  className?: string;
}> = ({ label, className = '-top-2 left-1/2 -translate-x-1/2' }) => (
  <span
    className={`pointer-events-none absolute z-40 rounded-[3px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[11px] font-bold leading-tight text-[#111] shadow-2xs whitespace-nowrap ${className}`}
  >
    {label}
  </span>
);

export const TopToolbar: React.FC<TopToolbarProps> = ({
  onOpenMaterialsDialog,
  onOpenMaxCutSettings,
  onOpenReportPrintModal,
  activeReportPrintMode = null,
  onOpenAddPanel,
  onOpenAddEdging,
  onOpenAddHardware,
  onOpenAddLabour,
  onOpenAddGroup,
  onEditSelectedPanel,
  onDeleteSelectedPanel,
  onDuplicateSelectedPanel,
  onMultiplyDuplicateSelected,
  onToggleExcludeSelected,
  onMoveSelectedUp,
  onMoveSelectedDown,
  onGroupSelected,
  onUngroupSelected,
  onMoveOutSelected,
  canGroupSelected = false,
  canUngroupSelected = false,
  canMoveOutSelected = false,
  canMoveSelectedUp = false,
  canMoveSelectedDown = false,
  onCutSelectedPanel,
  onCopySelectedPanel,
  onPastePanel,
  onImportCsvClick,
  onOpenImportInputItemsModal,
  onCombineJobClick,
  onBackupSettingsClick,
  onRestoreBackupClick,
  onImportOriginalMaxCut,
  onFocusLibraryClick,
  onExportCsvClick,
  onExportResourceSummaryClick,
  onOpenExportInputItemsModal,
  onOpenExportLayoutsModal,
  onOpenSendToMachineModal,
  onRequestNewProject,
  onRequestExit,
  onCheckForUpdates,
  onAbout,
  onOpenProjectClick,
  onOpenRecentFile,
  onSaveProjectClick,
  onSaveAsProjectClick,
  onMassChangeMaterial,
  onMatchGrainClick,
  onEditGrainMatchGroup,
  onManageGrainMatchGroups,
  hasGrainMatchGroup = false,
  hasSelectedPanel,
  selectedSheetIndex,
  onSelectSheetIndex,
  showShortcuts,
  onToggleShortcuts,
  onOpenCustomerSelector,
  onOpenOdooAddonModal,
  onOpenSendToOdooModal,
}) => {
  const {
    activeTab,
    setActiveTab,
    unit,
    materials,
    panels,
    setPanels,
    edgingItems,
    hardware,
    labour,
    groups,
    selectedItem,
    optimizationResult,
    isOptimizing,
    reOptimize,
    clearNewProject,
    loadSampleJob,
    recentFiles,
    settings,
    jobDetails,
  } = useProjectStore();

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [hoveredSubMenu, setHoveredSubMenu] = useState<'layout' | 'item_defaults' | 'arrange' | 'match_grain' | 'exclude' | null>(
    null
  );
  const [hoveredFileSubMenu, setHoveredFileSubMenu] = useState<
    'import' | 'export' | 'backup' | 'print' | 'batch_print' | 'recent' | null
  >(null);

  const toggleMenu = (name: string) => {
    setOpenMenu((prev) => (prev === name ? null : name));
    setHoveredSubMenu(null);
    setHoveredFileSubMenu(null);
  };

  const closeMenus = () => {
    setOpenMenu(null);
    setHoveredSubMenu(null);
    setHoveredFileSubMenu(null);
  };

  const hasItems =
    panels.length > 0 ||
    edgingItems.length > 0 ||
    hardware.length > 0 ||
    labour.length > 0 ||
    groups.length > 0;
  const sheets = optimizationResult.sheets;
  const totalLayouts = sheets.length;

  return (
    <header
      className="no-print select-none bg-[#ffffff] text-[#000] font-sans text-[12px]"
      onMouseLeave={closeMenus}
    >
      {/* 1. Classic Menu Bar: File | Edit | Manage | Library | Settings | Help (Pixel-sampled #F0F0F0) */}
      <div className="relative flex items-center gap-0.5 bg-[#f0f0f0] px-1 pt-[1px] pb-[2px] text-[12px] text-[#000]">
        {/* File Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('file')}
            className={`px-2 py-0.5 border ${
              openMenu === 'file'
                ? 'bg-[#cce8ff] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            File
          </button>
          {openMenu === 'file' && (
            <div className="absolute left-0 top-full z-50 w-[212px] border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] text-[#111]">
              {/* Left Vertical Icon Gutter Divider */}
              <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

              {/* New (Ctrl+N) */}
              <button
                type="button"
                onMouseEnter={() => setHoveredFileSubMenu(null)}
                onClick={() => {
                  if (onRequestNewProject) {
                    onRequestNewProject();
                  } else {
                    clearNewProject();
                  }
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    {/* Blank document page icon */}
                    <svg viewBox="0 0 16 16" className="w-4 h-4">
                      <path
                        d="M3 1.5h6.8L13 4.7v9.8H3V1.5z"
                        fill="#ffffff"
                        stroke="#8a96a6"
                        strokeWidth="1"
                      />
                      <path
                        d="M9.8 1.5v3.2H13"
                        fill="#e6eef7"
                        stroke="#8a96a6"
                        strokeWidth="1"
                      />
                    </svg>
                  </span>
                  <span className="pl-2">New</span>
                </span>
                <span className="text-[#444]">Ctrl+N</span>
              </button>

              {/* Open */}
              <button
                type="button"
                onMouseEnter={() => setHoveredFileSubMenu(null)}
                onClick={() => {
                  onOpenProjectClick();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    {/* Open yellow folder with green curved arrow */}
                    <svg viewBox="0 0 16 16" className="w-4 h-4">
                      <path
                        d="M1.5 4.5h4.2l1.3 1.5h6v6.5h-11.5V4.5z"
                        fill="#f5ce5b"
                        stroke="#b58922"
                        strokeWidth="0.9"
                      />
                      <path
                        d="M1.5 12.5l2-5.2h11l-2 5.2H1.5z"
                        fill="#fae078"
                        stroke="#b58922"
                        strokeWidth="0.9"
                      />
                      <path
                        d="M8.5 2.2c2.2 0 3.5 1.1 3.7 2.8m0 0l-1.5-1m1.5 1l1.2-1.2"
                        fill="none"
                        stroke="#1e8e3e"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="pl-2">Open</span>
                </span>
                <span className="text-[#444]">Ctrl+O</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Save (Ctrl+S) */}
              <button
                type="button"
                onMouseEnter={() => setHoveredFileSubMenu(null)}
                onClick={() => {
                  onSaveProjectClick();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    {/* Blue 3.5" Floppy Disk Icon */}
                    <svg viewBox="0 0 16 16" className="w-4 h-4">
                      <rect
                        x="2"
                        y="2"
                        width="12"
                        height="12"
                        rx="0.8"
                        fill="#2d72d2"
                        stroke="#1d4f91"
                        strokeWidth="0.9"
                      />
                      <rect
                        x="4.2"
                        y="2"
                        width="7.2"
                        height="4.3"
                        fill="#e2e8f0"
                        stroke="#1d4f91"
                        strokeWidth="0.6"
                      />
                      <rect x="8.8" y="2.6" width="1.6" height="3" fill="#2d72d2" />
                      <rect
                        x="3.6"
                        y="8.5"
                        width="8.8"
                        height="5.5"
                        fill="#ffffff"
                        stroke="#1d4f91"
                        strokeWidth="0.6"
                      />
                    </svg>
                  </span>
                  <span className="pl-2">Save</span>
                </span>
                <span className="text-[#444]">Ctrl+S</span>
              </button>

              {/* Save As... (Ctrl+Alt+S) */}
              <button
                type="button"
                onMouseEnter={() => setHoveredFileSubMenu(null)}
                onClick={() => {
                  if (onSaveAsProjectClick) {
                    onSaveAsProjectClick();
                  } else {
                    onSaveProjectClick();
                  }
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>Save As...</span>
                <span className="text-[#444]">Ctrl+Alt+S</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Import ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('import')}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenImportInputItemsModal) onOpenImportInputItemsModal();
                    else onImportCsvClick();
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'import'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Import</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'import' && (
                  <div className="absolute left-full top-0 z-50 w-48 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenImportInputItemsModal) onOpenImportInputItemsModal();
                        else onImportCsvClick();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Input Items
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMaterialsDialog('sheets');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Materials
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onCombineJobClick) onCombineJobClick();
                        else loadSampleJob();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Library Items
                    </button>
                  </div>
                )}
              </div>

              {/* Export ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('export')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onExportCsvClick?.();
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'export'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Export</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'export' && (
                  <div className="absolute left-full top-0 z-50 w-48 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenExportInputItemsModal) onOpenExportInputItemsModal();
                        else onExportCsvClick?.();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Input Items
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMaterialsDialog('sheets');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Materials
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMaterialsDialog('edging');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Library Items
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExportLayoutsModal?.();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Optimization Layouts
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExportResourceSummaryClick?.();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Resource Summary
                    </button>
                  </div>
                )}
              </div>

              {/* Backup ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('backup')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onBackupSettingsClick?.();
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'backup'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Backup</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'backup' && (
                  <div className="absolute left-full top-0 z-50 w-44 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    <button
                      type="button"
                      onClick={() => {
                        onBackupSettingsClick?.();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Create Backup
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreBackupClick?.();
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Restore Backup
                    </button>
                    {onImportOriginalMaxCut && (
                      <button type="button" onClick={() => { closeMenus(); onImportOriginalMaxCut(); }}
                        className="w-full whitespace-nowrap py-1 pl-9 pr-3 text-left hover:bg-[#b5d7f3]">
                        Import from Original MaxCut…
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Print ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('print')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenReportPrintModal('reports', 'single');
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'print'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Print</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'print' && (
                  <div className="absolute left-full top-0 z-50 w-48 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReportPrintModal('reports', 'single');
                        closeMenus();
                      }}
                      className="w-full flex items-center justify-between text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      <span>Reports</span>
                      <span className="text-[#444]">Ctrl+P</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReportPrintModal('labels', 'single');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Labels
                    </button>
                  </div>
                )}
              </div>

              {/* Batch Print ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('batch_print')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenReportPrintModal('reports', 'batch');
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'batch_print'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Batch Print</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'batch_print' && (
                  <div className="absolute left-full top-0 z-50 w-48 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReportPrintModal('reports', 'batch');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Reports
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReportPrintModal('labels', 'batch');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3]"
                    >
                      Labels
                    </button>
                  </div>
                )}
              </div>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Recent Files ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredFileSubMenu('recent')}
              >
                <button
                  type="button"
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1 border ${
                    hoveredFileSubMenu === 'recent'
                      ? 'bg-[#e5f3ff] border-[#7eb4ea]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Recent Files</span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredFileSubMenu === 'recent' && (
                  <div className="absolute left-full top-0 z-50 min-w-[280px] max-w-[520px] w-max border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    {recentFiles.length === 0 ? (
                      <div className="pl-9 pr-4 py-1 text-[#777] italic">No recent files</div>
                    ) : (
                      recentFiles.map((rf) => (
                        <button
                          key={`${rf.path || rf.name}-${rf.openedAt}`}
                          type="button"
                          onClick={() => {
                            if (onOpenRecentFile) {
                              onOpenRecentFile(rf.path || '', rf.name);
                            } else {
                              onOpenProjectClick();
                            }
                            closeMenus();
                          }}
                          className="w-full text-left pl-9 pr-4 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] truncate"
                          title={rf.path || rf.name}
                        >
                          {rf.path || rf.name}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Exit (Alt+F4) */}
              <button
                type="button"
                onMouseEnter={() => setHoveredFileSubMenu(null)}
                onClick={() => {
                  closeMenus();
                  if (onRequestExit) {
                    onRequestExit();
                  } else {
                    window.close();
                  }
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    {/* Yellow folder with red arrow pointing out */}
                    <svg viewBox="0 0 16 16" className="w-4 h-4">
                      <path
                        d="M1.5 4.5h4.2l1.3 1.5h6v6.5h-11.5V4.5z"
                        fill="#f5ce5b"
                        stroke="#b58922"
                        strokeWidth="0.9"
                      />
                      <path
                        d="M1.5 12.5l2-5.2h11l-2 5.2H1.5z"
                        fill="#fae078"
                        stroke="#b58922"
                        strokeWidth="0.9"
                      />
                      <path
                        d="M7.5 4.2c0-1.6 1.3-2.5 3.4-2.5m0 0L9.5 0.8m1.4 0.9L9.6 2.8"
                        fill="none"
                        stroke="#d93025"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="pl-2">Exit</span>
                </span>
                <span className="text-[#444]">Alt+F4</span>
              </button>
            </div>
          )}
        </div>

        {/* Edit Menu (Matches Screenshot 3!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('edit')}
            className={`px-2 py-0.5 border ${
              openMenu === 'edit'
                ? 'bg-[#cce8ff] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            Edit
          </button>
          {openMenu === 'edit' && (
            <div className="absolute left-0 top-full z-50 w-[240px] border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] text-[#111]">
              <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

              {/* Duplicate (Ctrl+D) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel) onDuplicateSelectedPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <Copy className="w-3.5 h-3.5 text-[#555]" />
                  </span>
                  <span className="pl-2">Duplicate</span>
                </span>
                <span className="text-[#555]">Ctrl+D</span>
              </button>

              {/* Multiply Duplicate (Ctrl+M) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel) {
                    if (onMultiplyDuplicateSelected) onMultiplyDuplicateSelected();
                    else onDuplicateSelectedPanel();
                  }
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <Copy className="w-3.5 h-3.5 text-[#555]" />
                  </span>
                  <span className="pl-2">Multiply Duplicate</span>
                </span>
                <span className="text-[#555]">Ctrl+M</span>
              </button>

              {/* Cut (Ctrl+X) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel && onCutSelectedPanel) onCutSelectedPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <Scissors className="w-3.5 h-3.5 text-[#555]" />
                  </span>
                  <span className="pl-2">Cut</span>
                </span>
                <span className="text-[#555]">Ctrl+X</span>
              </button>

              {/* Copy (Ctrl+C) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel && onCopySelectedPanel) onCopySelectedPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <Copy className="w-3.5 h-3.5 text-[#555]" />
                  </span>
                  <span className="pl-2">Copy</span>
                </span>
                <span className="text-[#555]">Ctrl+C</span>
              </button>

              {/* Paste (Ctrl+V) */}
              <button
                type="button"
                onClick={() => {
                  if (onPastePanel) onPastePanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <ClipboardPaste className="w-3.5 h-3.5 text-[#555]" />
                  </span>
                  <span className="pl-2">Paste</span>
                </span>
                <span className="text-[#555]">Ctrl+V</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Add (Insert / Alt+Enter) */}
              <button
                type="button"
                onClick={() => {
                  onOpenAddPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <PlusCircle className="w-4 h-4 text-[#16a34a] fill-[#dcfce7]" />
                  </span>
                  <span className="pl-2">Add</span>
                </span>
                <span className="text-[#555]">Insert / Alt+Enter</span>
              </button>

              {/* Add Input Items (Ctrl+Insert / Ctrl+I) */}
              <button
                type="button"
                onClick={() => {
                  onOpenAddPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <PlusCircle className="w-4 h-4 text-[#16a34a] fill-[#dcfce7]" />
                  </span>
                  <span className="pl-2">Add Input Items</span>
                </span>
                <span className="text-[#555]">Ctrl+Insert / Ctrl+I</span>
              </button>

              {/* Edit (Enter) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel) onEditSelectedPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <Info className="w-4 h-4 text-[#2563eb] fill-[#dbeafe]" />
                  </span>
                  <span className="pl-2">Edit</span>
                </span>
                <span className="text-[#555]">Enter</span>
              </button>

              {/* Delete (Del) */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (hasSelectedPanel) onDeleteSelectedPanel();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <MinusCircle className="w-4 h-4 text-[#dc2626] fill-[#fee2e2]" />
                  </span>
                  <span className="pl-2">Delete</span>
                </span>
                <span className="text-[#555]">Del</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Exclude ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredSubMenu('exclude')}
              >
                <button
                  type="button"
                  disabled={!hasSelectedPanel}
                  className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
                >
                  <span className="flex items-center">
                    <span className="w-7 flex items-center justify-center shrink-0 text-[#666] font-bold text-[12px]">
                      ✕
                    </span>
                    <span className="pl-2">Exclude</span>
                  </span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredSubMenu === 'exclude' && hasSelectedPanel && (() => {
                  const selPanel = selectedItem?.kind === 'panel' ? panels.find((p) => p.id === selectedItem.id) : undefined;
                  const isExcluded = selPanel?.enabled === false;
                  return (
                    <div className="absolute left-full top-0 z-50 w-52 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                      <button
                        type="button"
                        disabled={isExcluded}
                        onClick={() => {
                          if (selPanel) {
                            setPanels((prev) => prev.map((p) => (p.id === selPanel.id ? { ...p, enabled: false } : p)));
                          } else {
                            onToggleExcludeSelected?.();
                          }
                          closeMenus();
                        }}
                        className="w-full text-left px-4 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
                      >
                        Exclude from Optimization
                      </button>
                      <button
                        type="button"
                        disabled={!isExcluded}
                        onClick={() => {
                          if (selPanel) {
                            setPanels((prev) => prev.map((p) => (p.id === selPanel.id ? { ...p, enabled: true } : p)));
                          } else {
                            onToggleExcludeSelected?.();
                          }
                          closeMenus();
                        }}
                        className="w-full text-left px-4 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
                      >
                        Include in Optimization
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Arrange ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredSubMenu('arrange')}
              >
                <button
                  type="button"
                  disabled={!hasSelectedPanel}
                  className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-40 border border-transparent hover:border-[#7eb4ea]"
                >
                  <span className="flex items-center">
                    <span className="w-7 flex items-center justify-center shrink-0">
                      <Layers className="w-3.5 h-3.5 text-[#2563eb]" />
                    </span>
                    <span className="pl-2">Arrange</span>
                  </span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredSubMenu === 'arrange' && hasSelectedPanel && (
                  <div className="absolute left-full top-0 z-50 w-56 border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    <button
                      type="button"
                      disabled={!canGroupSelected}
                      onClick={() => {
                        onGroupSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/groupitems.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Group</span>
                      <span className="text-[11px] text-[#555] ml-4">Ctrl+Num +</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canUngroupSelected}
                      onClick={() => {
                        onUngroupSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/ungroup.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Ungroup</span>
                      <span className="text-[11px] text-[#555] ml-4">Ctrl+Num -</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveOutSelected}
                      onClick={() => {
                        onMoveOutSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_out.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Out</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Left</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveSelectedUp}
                      onClick={() => {
                        onMoveSelectedUp?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_up.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Up</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Up</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveSelectedDown}
                      onClick={() => {
                        onMoveSelectedDown?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_down.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Down</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Down</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mass Changes (Ctrl+Shift+M) */}
              <button
                type="button"
                onClick={() => {
                  onMassChangeMaterial();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <img src="/icons/maxcut/sml_button_mass_change.png" alt="" className="w-4 h-4 object-contain" />
                  </span>
                  <span className="pl-2">Mass Changes</span>
                </span>
                <span className="text-[#555]">Ctrl+Shift+M</span>
              </button>

              {/* Match Grain ▸ */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredSubMenu('match_grain')}
              >
                <button
                  type="button"
                  className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
                >
                  <span className="flex items-center">
                    <span className="w-7 flex items-center justify-center shrink-0">
                      <ArrowRightCircle className="w-3.5 h-3.5 text-[#0284c7]" />
                    </span>
                    <span className="pl-2">Match Grain</span>
                  </span>
                  <span className="text-[9px] text-[#222]">▶</span>
                </button>
                {hoveredSubMenu === 'match_grain' && (
                  <div className="absolute left-full top-0 z-50 w-64 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <button
                      type="button"
                      disabled={!hasSelectedPanel}
                      onClick={() => {
                        onMatchGrainClick?.();
                        closeMenus();
                      }}
                      className="w-full flex items-center justify-between text-left px-4 py-1 hover:bg-[#b5d7f3] disabled:opacity-40"
                    >
                      <span>Match Grain on Selected Panels</span>
                      <span className="text-[#555] text-[11px]">Ctrl+G</span>
                    </button>
                    <button
                      type="button"
                      disabled={!hasGrainMatchGroup}
                      onClick={() => {
                        onEditGrainMatchGroup?.();
                        closeMenus();
                      }}
                      className="w-full flex items-center justify-between text-left px-4 py-1 hover:bg-[#b5d7f3] disabled:opacity-40"
                    >
                      <span>Edit Grain Match Group</span>
                      <span className="text-[#555] text-[11px]">Ctrl+Shift+G</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onManageGrainMatchGroups?.();
                        closeMenus();
                      }}
                      className="w-full text-left px-4 py-1 hover:bg-[#b5d7f3]"
                    >
                      Manage Grain Match Groups
                    </button>
                  </div>
                )}
              </div>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Optimize (F5) */}
              <button
                type="button"
                onClick={() => {
                  reOptimize();
                  closeMenus();
                }}
                className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <div className="grid grid-cols-2 gap-0.5 w-3.5 h-3.5 p-0.5 bg-[#333] rounded-[1px]">
                      <div className="bg-[#f43f5e]" />
                      <div className="bg-[#22c55e]" />
                      <div className="bg-[#3b82f6]" />
                      <div className="bg-[#eab308]" />
                    </div>
                  </span>
                  <span className="pl-2 font-bold text-[#111]">Optimize</span>
                </span>
                <span className="text-[#555]">Ctrl+O</span>
              </button>
            </div>
          )}
        </div>

        {/* Manage Menu (Matches Screenshot 1!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('manage')}
            className={`px-2 py-0.5 border ${
              openMenu === 'manage'
                ? 'bg-[#cce8ff] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            Manage
          </button>
          {openMenu === 'manage' && (
            <div className="absolute left-0 top-full z-50 w-[210px] border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] text-[#111]">
              <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

              {/* Sheet Materials */}
              <button
                type="button"
                onClick={() => {
                  onOpenMaterialsDialog('sheets');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Black vertical board icon */}
                  <span className="w-2.5 h-4 bg-[#111] rounded-[1px] block" />
                </span>
                <span className="pl-2">Sheet Materials</span>
              </button>

              {/* Edging Materials */}
              <button
                type="button"
                onClick={() => {
                  onOpenMaterialsDialog('edging');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Rounded pill/capsule outline */}
                  <span className="w-2 h-4 border-2 border-[#111] rounded-full block" />
                </span>
                <span className="pl-2">Edging Materials</span>
              </button>

              {/* Hardware Materials */}
              <button
                type="button"
                onClick={() => {
                  onOpenMaterialsDialog('hardware');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Crossed wrench and screwdriver */}
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5">
                    <path
                      d="M2 14l5-5m-1-4l3 3 5-5-2-2-4 4-2-2z"
                      stroke="#222"
                      strokeWidth="1.2"
                      fill="none"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
                <span className="pl-2">Hardware Materials</span>
              </button>

              {/* Labour Resources */}
              <button
                type="button"
                onClick={() => {
                  onOpenMaterialsDialog('labour');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Worker with helmet */}
                  <svg viewBox="0 0 16 16" className="w-4 h-4">
                    <circle cx="8" cy="6" r="3" fill="#222" />
                    <path d="M4 6.5C4 4 6 2 8 2s4 2 4 4.5H4z" fill="#f59e0b" />
                    <path d="M3 14c0-2.5 2.5-4 5-4s5 1.5 5 4H3z" fill="#222" />
                  </svg>
                </span>
                <span className="pl-2">Labor Resources</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Customers */}
              <button
                type="button"
                onClick={() => {
                  onOpenCustomerSelector?.();
                  closeMenus();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>Customers</span>
              </button>
            </div>
          )}
        </div>

        {/* Library Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('library')}
            className={`px-2 py-0.5 border ${
              openMenu === 'library'
                ? 'bg-[#cce8ff] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            Library
          </button>
          {openMenu === 'library' && (
            <div className="absolute left-0 top-full z-50 w-52 border border-[#999] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
              <button
                onClick={() => {
                  setActiveTab('input');
                  onOpenAddPanel();
                  closeMenus();
                }}
                className="w-full text-left px-6 py-1.5 hover:bg-[#b5d7f3]"
              >
                Add *Panel Item...
              </button>
              <button
                onClick={() => {
                  loadSampleJob();
                  closeMenus();
                }}
                className="w-full text-left px-6 py-1.5 hover:bg-[#b5d7f3]"
              >
                Insert F300 & FC90 Units
              </button>
            </div>
          )}
        </div>

        {/* Settings Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('settings')}
            className={`px-2 py-0.5 border ${
              openMenu === 'settings'
                ? 'bg-[#b5d7f3] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            Settings
          </button>

          {openMenu === 'settings' && (
            <div className="absolute left-0 top-full z-50 w-56 border border-[#999] bg-[#f2f2f2] shadow-lg py-1 text-[12px] text-[#111]">
              <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

              <button
                onClick={() => {
                  onOpenMaxCutSettings('wizard');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Launch Setup Wizard
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              <button
                onClick={() => {
                  onOpenMaxCutSettings('language');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full flex items-center text-left pl-1.5 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                <span className="w-7 flex items-center justify-center">
                  <Globe className="w-4 h-4 text-[#0284c7] fill-[#22c55e]/30" />
                </span>
                <span>Language</span>
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('currency');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Currency
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('tax');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Tax
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('theme');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Theme
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('imperial_metric');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Imperial / Metric
              </button>

              {/* Layout Cascading Submenu */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredSubMenu('layout')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenMaxCutSettings('layout', 'Optimization Method');
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1.5 border ${
                    hoveredSubMenu === 'layout'
                      ? 'bg-[#e5f3ff] border-[#0078d7]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Layout</span>
                  <span className="text-[10px]">▶</span>
                </button>

                {hoveredSubMenu === 'layout' && (
                  <div className="absolute left-full top-0 z-50 w-56 border border-[#999] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    {[
                      'Optimization Method',
                      'Optimization Engine',
                      'Panel Labeling',
                      'Wastage Placement',
                      'Layout Grouping',
                    ].map((subItem) => (
                      <button
                        key={subItem}
                        onClick={() => {
                          onOpenMaxCutSettings('layout', subItem);
                          closeMenus();
                        }}
                        className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                      >
                        {subItem}
                      </button>
                    ))}
                    <div className="my-1 ml-8 border-t border-[#d8d8d8]" />
                    {['Saw Kerf', 'Sheet Trim Settings'].map((subItem) => (
                      <button
                        key={subItem}
                        onClick={() => {
                          onOpenMaxCutSettings('layout', subItem);
                          closeMenus();
                        }}
                        className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                      >
                        {subItem}
                      </button>
                    ))}
                    <div className="my-1 ml-8 border-t border-[#d8d8d8]" />
                    {['Font Settings', 'Text Settings', 'Line / Fill Settings'].map(
                      (subItem) => (
                        <button
                          key={subItem}
                          onClick={() => {
                            onOpenMaxCutSettings('layout', subItem);
                            closeMenus();
                          }}
                          className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                        >
                          {subItem}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* Item Defaults Cascading Submenu */}
              <div
                className="relative"
                onMouseEnter={() => setHoveredSubMenu('item_defaults')}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenMaxCutSettings('item_defaults', 'Input Panel');
                    closeMenus();
                  }}
                  className={`w-full flex items-center justify-between text-left pl-9 pr-2.5 py-1.5 border ${
                    hoveredSubMenu === 'item_defaults'
                      ? 'bg-[#e5f3ff] border-[#0078d7]'
                      : 'border-transparent hover:bg-[#b5d7f3]'
                  }`}
                >
                  <span>Item Defaults</span>
                  <span className="text-[10px]">▶</span>
                </button>

                {hoveredSubMenu === 'item_defaults' && (
                  <div className="absolute left-full top-0 z-50 w-52 border border-[#999] bg-[#f2f2f2] shadow-lg py-1 text-[12px]">
                    <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />
                    {['Input Panel', 'Input Edging'].map((subItem) => (
                      <button
                        key={subItem}
                        onClick={() => {
                          onOpenMaxCutSettings('item_defaults', subItem);
                          closeMenus();
                        }}
                        className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                      >
                        {subItem}
                      </button>
                    ))}
                    <div className="my-1 ml-8 border-t border-[#d8d8d8]" />
                    {['Grooving Settings', 'Hole Settings'].map((subItem) => (
                      <button
                        key={subItem}
                        onClick={() => {
                          onOpenMaxCutSettings('item_defaults', subItem);
                          closeMenus();
                        }}
                        className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                      >
                        {subItem}
                      </button>
                    ))}
                    <div className="my-1 ml-8 border-t border-[#d8d8d8]" />
                    <button
                      onClick={() => {
                        onOpenMaxCutSettings('item_defaults', 'Unrecognized Item');
                        closeMenus();
                      }}
                      className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
                    >
                      Unrecognized Item
                    </button>
                  </div>
                )}
              </div>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              <button
                onClick={() => {
                  onOpenMaxCutSettings('general', 'Your Details');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                General Settings
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('general', 'Summary & Markup');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Summary &amp; Markup
              </button>

              <button
                onClick={() => {
                  onOpenMaxCutSettings('print');
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7]"
              >
                Print Settings
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              <button
                onClick={() => {
                  onOpenOdooAddonModal?.();
                  closeMenus();
                }}
                onMouseEnter={() => setHoveredSubMenu(null)}
                className="w-full text-left pl-9 pr-4 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] flex items-center justify-between"
              >
                <span>Addons (Odoo Connector)...</span>
                {settings.odooAddon?.enabled && (
                  <span className="ml-2 px-1.5 py-[1px] rounded bg-[#f3e8ff] text-[#714B67] text-[10px] font-semibold">
                    ON
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Help Menu (Matches Screenshot 2!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('help')}
            className={`px-2 py-0.5 border ${
              openMenu === 'help'
                ? 'bg-[#cce8ff] border-[#0078d7]'
                : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#cce8ff]'
            }`}
          >
            Help
          </button>
          {openMenu === 'help' && (
            <div className="absolute left-0 top-full z-50 w-[230px] border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] text-[#111]">
              <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

              {/* Subscribe */}
              <button
                type="button"
                onClick={() => {
                  alert('MaxCut Business Edition 2.9.6.7 — All Features Unlocked');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  <span className="w-4 h-4 rounded-full bg-[#0284c7] text-white flex items-center justify-center text-[10px] font-serif font-bold italic">
                    i
                  </span>
                </span>
                <span className="pl-2">Subscribe</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* How do I? */}
              <button
                type="button"
                onClick={() => {
                  window.open('https://www.maxcutsoftware.com/support', '_blank');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>How do I?</span>
              </button>

              {/* View Online Video Tutorials */}
              <button
                type="button"
                onClick={() => {
                  window.open('https://www.maxcutsoftware.com/tutorials', '_blank');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Film movie camera */}
                  <svg viewBox="0 0 16 16" className="w-4 h-4 text-[#333]">
                    <rect x="1" y="4" width="10" height="8" rx="1" fill="#222" />
                    <circle cx="3.5" cy="2.5" r="1.5" fill="#222" />
                    <circle cx="8.5" cy="2.5" r="1.5" fill="#222" />
                    <polygon points="12,6 15,4 15,12 12,10" fill="#222" />
                  </svg>
                </span>
                <span className="pl-2">View Online Video Tutorials</span>
              </button>

              {/* View Keyboard Shortcuts */}
              <button
                type="button"
                onClick={() => {
                  onToggleShortcuts();
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  <Keyboard className="w-3.5 h-3.5 text-[#333]" />
                </span>
                <span className="pl-2">View Keyboard Shortcuts</span>
              </button>

              {/* Send Us Feedback */}
              <button
                type="button"
                onClick={() => {
                  alert('Thank you for your feedback! MaxCut Business Edition team.');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Yellow clipboard with white page */}
                  <svg viewBox="0 0 16 16" className="w-4 h-4">
                    <rect x="2" y="3" width="10" height="12" rx="1" fill="#f59e0b" />
                    <rect x="4" y="5" width="8" height="9" rx="0.5" fill="#ffffff" stroke="#999" strokeWidth="0.5" />
                    <rect x="4" y="1.5" width="6" height="2" rx="0.5" fill="#78350f" />
                  </svg>
                </span>
                <span className="pl-2">Send Us Feedback</span>
              </button>

              {/* Bundle Files for Support */}
              <button
                type="button"
                onClick={() => {
                  alert('Support bundle generated.');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>Bundle Files for Support</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* Desktop updates */}
              <button
                type="button"
                onClick={() => {
                  closeMenus();
                  onCheckForUpdates?.();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>Check for Updates…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenus();
                  onAbout?.();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>About MaxCut…</span>
              </button>

              {/* Report a Bug */}
              <button
                type="button"
                onClick={() => {
                  alert('Bug reporting portal opened.');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span className="w-7 flex items-center justify-center shrink-0">
                  {/* Red ladybug icon */}
                  <svg viewBox="0 0 16 16" className="w-4 h-4">
                    <circle cx="8" cy="9" r="4.5" fill="#dc2626" />
                    <circle cx="8" cy="3.5" r="2" fill="#111" />
                    <line x1="8" y1="4.5" x2="8" y2="13.5" stroke="#111" strokeWidth="1" />
                    <circle cx="6" cy="8" r="0.8" fill="#111" />
                    <circle cx="10" cy="8" r="0.8" fill="#111" />
                    <circle cx="6" cy="11" r="0.8" fill="#111" />
                    <circle cx="10" cy="11" r="0.8" fill="#111" />
                  </svg>
                </span>
                <span className="pl-2">Report a Bug</span>
              </button>

              {/* Suggest a feature/improvement */}
              <button
                type="button"
                onClick={() => {
                  alert('Feature suggestion submitted.');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>Suggest a feature/improvement</span>
              </button>

              <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

              {/* License Information */}
              <button
                type="button"
                onClick={() => {
                  alert('MaxCut Business Edition 2.9.6.7\nEdition: Business\nLicense: Valid & Activated');
                  closeMenus();
                }}
                className="w-full flex items-center text-left pl-9 pr-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
              >
                <span>License Information</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleShortcuts}
          className={`ml-1 px-1.5 py-0.5 border cursor-pointer flex items-center justify-center ${
            showShortcuts
              ? 'bg-[#8bd3f7] border-[#0078d7]'
              : 'border-transparent hover:bg-[#e5f3ff] hover:border-[#0078d7]'
          }`}
          title="Toggle Keyboard Shortcuts"
        >
          {/* Authentic crisp dark pixel keyboard icon matching MaxCut 2.9.6.8 */}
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
      </div>

      {/* 2. Authentic MaxCut WPF Folder Tabs on Pure #FFFFFF Strip */}
      <div className="flex items-end bg-[#ffffff] pl-[2px] pt-[5px] border-b border-[#c7c7c7]">
        {(
          [
            ['job_details', 'Job Details', 'Ctrl+1'],
            ['input', 'Input Items', 'Ctrl+2'],
            ['layout', 'Optimized Sheets', 'Ctrl+3'],
            ['summary', 'Summary', 'Ctrl+4'],
          ] as [ActiveTab, string, string][]
        ).map(([tabId, label, shortcutKey], idx) => {
          const isActive = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`relative px-[8px] text-[12px] border-t border-l border-r cursor-pointer transition-none leading-none ${
                idx > 0 ? '-ml-px' : ''
              } ${
                isActive
                  ? 'bg-[#ffffff] border-[#a0a0a0] text-[#000000] font-normal h-[23px] -mb-px pb-[2px] z-10'
                  : 'bg-gradient-to-b from-[#f0f0f0] to-[#e4e4e4] border-[#c4c4c4] text-[#000000] h-[20px] hover:from-[#f6f6f6] hover:to-[#eaeaea]'
              }`}
            >
              {showShortcuts && (
                <ShortcutBadge label={shortcutKey} className="-top-2.5 left-1" />
              )}
              {label}
            </button>
          );
        })}
      </div>

      {/* 3. Authentic 2-Zone Glossy Silver Metallic ToolStrip (Input Items, Optimized Sheets, Summary) */}
      {(activeTab === 'input' || activeTab === 'layout' || activeTab === 'summary') && (
        <div className="bg-[#ffffff] px-[4px] pt-[3px] pb-[4px] flex items-stretch gap-1 overflow-visible">
        {activeTab === 'summary' ? (
          /* SUMMARY METALLIC TOOLBAR */
          <div
            className={`flex-1 flex items-center gap-2 px-2 h-[42px] ${
              panels.length > 0 ? 'mc-toolbar-strip' : 'mc-toolbar-strip-muted'
            }`}
          >
            <div className="flex flex-col gap-[2px] pr-1.5 py-1">
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
            </div>

            {/* Labels */}
            <button
              type="button"
              disabled={panels.length === 0}
              onClick={() => {
                closeMenus();
                onOpenReportPrintModal('labels');
              }}
              className={`mc-ribbon-btn relative flex flex-col items-center justify-center px-2.5 py-0.5 ${
                panels.length === 0
                  ? 'opacity-30 grayscale pointer-events-none cursor-default'
                  : 'cursor-pointer'
              }`}
            >
              <img src="/icons/maxcut/label.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${panels.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                <span>Labels</span>
                <span className="text-[8px] leading-none">▾</span>
              </span>
            </button>

            {/* Reports */}
            <button
              type="button"
              aria-keyshortcuts="Control+P"
              disabled={panels.length === 0}
              onClick={() => {
                closeMenus();
                onOpenReportPrintModal('reports');
              }}
              className={`mc-ribbon-btn relative flex flex-col items-center justify-center px-2.5 py-0.5 ${
                panels.length === 0
                  ? 'opacity-30 grayscale pointer-events-none cursor-default'
                  : 'cursor-pointer'
              }`}
            >
              <img src="/icons/maxcut/sml_report.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${panels.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                <span>Reports</span>
                <span className="text-[8px] leading-none">▾</span>
              </span>
              {showShortcuts && <ShortcutBadge label="Ctrl+P" />}
            </button>

            {/* Export ▾ */}
            <div className="relative">
              <button
                type="button"
                disabled={panels.length === 0}
                onClick={() =>
                  setOpenMenu(
                    openMenu === 'ribbon_summary_export'
                      ? null
                      : 'ribbon_summary_export'
                  )
                }
                className={`mc-ribbon-btn flex flex-col items-center justify-center px-2.5 py-0.5 ${
                  panels.length === 0
                    ? 'opacity-30 grayscale pointer-events-none cursor-default'
                    : openMenu === 'ribbon_summary_export'
                    ? 'mc-ribbon-btn-active cursor-pointer'
                    : 'cursor-pointer'
                }`}
              >
                <img src="/icons/maxcut/check.png" alt="" className="w-[18px] h-[18px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${panels.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                  <span>Export</span>
                  <span className="text-[8px] leading-none">▾</span>
                </span>
              </button>

              {openMenu === 'ribbon_summary_export' && (
                <div className="absolute left-0 top-full mt-0.5 z-50 w-[185px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-0.5 text-[12px] text-[#111]">
                  <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                  {[
                    {
                      label: 'Input Items',
                      action: () =>
                        onOpenExportInputItemsModal
                          ? onOpenExportInputItemsModal()
                          : onExportCsvClick?.(),
                    },
                    {
                      label: 'Optimization Layouts',
                      action: () =>
                        onOpenExportLayoutsModal
                          ? onOpenExportLayoutsModal()
                          : onExportCsvClick?.(),
                    },
                    {
                      label: 'Resource Summary',
                      action: () => onExportResourceSummaryClick?.(),
                    },
                  ].map(({ label, action }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        action();
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Summary Settings */}
            <div className="relative ml-2">
              <button
                type="button"
                disabled={panels.length === 0}
                onClick={() =>
                  setOpenMenu(
                    openMenu === 'ribbon_summary_settings'
                      ? null
                      : 'ribbon_summary_settings'
                  )
                }
                className={`mc-ribbon-btn flex flex-col items-center justify-center px-3 py-0.5 ${
                  panels.length === 0
                    ? 'opacity-30 grayscale pointer-events-none cursor-default'
                    : openMenu === 'ribbon_summary_settings'
                    ? 'mc-ribbon-btn-active cursor-pointer'
                    : 'cursor-pointer'
                }`}
              >
                <img src="/icons/maxcut/panel_settings.png" alt="" className="w-[18px] h-[18px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1.5 ${panels.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                  <span>Summary Settings</span>
                  <span className="text-[8px] leading-none">▾</span>
                </span>
              </button>

              {openMenu === 'ribbon_summary_settings' && (
                <div className="absolute left-0 top-full mt-0.5 z-50 w-[195px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                  <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                  {['Markup & Summary Display', 'Tax Settings', 'Currency Settings'].map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        if (item === 'Markup & Summary Display') onOpenMaxCutSettings('general', 'Summary & Markup');
                        else if (item === 'Tax Settings') onOpenMaxCutSettings('tax');
                        else if (item === 'Currency Settings') onOpenMaxCutSettings('currency');
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'layout' ? (
          /* OPTIMIZED SHEETS METALLIC TOOLBAR */
          <div
            className={`flex-1 flex items-center gap-1.5 px-2 h-[42px] ${
              sheets.length > 0 ? 'mc-toolbar-strip' : 'mc-toolbar-strip-muted'
            }`}
          >
            <div className="flex flex-col gap-[2px] pr-1.5 py-1">
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
              <span className="w-[2px] h-[2px] bg-[#666] shadow-[1px_1px_0_#fff]" />
            </div>

            {/* Labels */}
            <button
              type="button"
              disabled={sheets.length === 0}
              onClick={() => {
                closeMenus();
                onOpenReportPrintModal('labels');
              }}
              className={`mc-ribbon-btn relative flex flex-col items-center justify-center px-2.5 py-0.5 ${
                sheets.length === 0
                  ? 'opacity-30 grayscale pointer-events-none cursor-default'
                  : activeReportPrintMode === 'labels'
                  ? 'mc-ribbon-btn-active cursor-pointer'
                  : 'cursor-pointer'
              }`}
            >
              <img src="/icons/maxcut/label.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                <span>Labels</span>
                <span className="text-[8px] leading-none">▾</span>
              </span>
            </button>

            {/* Reports */}
            <button
              type="button"
              aria-keyshortcuts="Control+P"
              disabled={sheets.length === 0}
              onClick={() => {
                closeMenus();
                onOpenReportPrintModal('reports');
              }}
              className={`mc-ribbon-btn relative flex flex-col items-center justify-center px-2.5 py-0.5 ${
                sheets.length === 0
                  ? 'opacity-30 grayscale pointer-events-none cursor-default'
                  : activeReportPrintMode === 'reports'
                  ? 'mc-ribbon-btn-active cursor-pointer'
                  : 'cursor-pointer'
              }`}
            >
              <img src="/icons/maxcut/sml_report.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                <span>Reports</span>
                <span className="text-[8px] leading-none">▾</span>
              </span>
              {showShortcuts && <ShortcutBadge label="Ctrl+P" />}
            </button>

            {/* Export ▾ */}
            <div className="relative">
              <button
                type="button"
                disabled={sheets.length === 0}
                onClick={() =>
                  setOpenMenu(
                    openMenu === 'ribbon_layout_export'
                      ? null
                      : 'ribbon_layout_export'
                  )
                }
                className={`mc-ribbon-btn flex flex-col items-center justify-center px-2.5 py-0.5 ${
                  sheets.length === 0
                    ? 'opacity-30 grayscale pointer-events-none cursor-default'
                    : openMenu === 'ribbon_layout_export'
                    ? 'mc-ribbon-btn-active cursor-pointer'
                    : 'cursor-pointer'
                }`}
              >
                <img src="/icons/maxcut/check.png" alt="" className="w-[18px] h-[18px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                  <span>Export</span>
                  <span className="text-[8px] leading-none">▾</span>
                </span>
              </button>

              {openMenu === 'ribbon_layout_export' && (
                <div className="absolute left-0 top-full mt-0.5 z-50 w-[185px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-0.5 text-[12px] text-[#111]">
                  <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                  {[
                    {
                      label: 'Input Items',
                      action: () =>
                        onOpenExportInputItemsModal
                          ? onOpenExportInputItemsModal()
                          : onExportCsvClick?.(),
                    },
                    {
                      label: 'Optimization Layouts',
                      action: () =>
                        onOpenExportLayoutsModal
                          ? onOpenExportLayoutsModal()
                          : onExportCsvClick?.(),
                    },
                    {
                      label: 'Resource Summary',
                      action: () => onExportResourceSummaryClick?.(),
                    },
                  ].map(({ label, action }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        action();
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Send to Machine */}
            <button
              type="button"
              disabled={sheets.length === 0}
              onClick={() => {
                closeMenus();
                if (onOpenSendToMachineModal) {
                  onOpenSendToMachineModal();
                }
              }}
              className={`mc-ribbon-btn flex flex-col items-center justify-center px-2.5 py-0.5 ${
                sheets.length === 0
                  ? 'opacity-30 grayscale pointer-events-none cursor-default'
                  : 'cursor-pointer'
              }`}
            >
              <img src="/icons/maxcut/sendtomachine.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                Send to Machine
              </span>
            </button>

            {/* Layout Settings Dropdown */}
            <div className="relative ml-2">
              <button
                type="button"
                disabled={sheets.length === 0}
                onClick={() =>
                  setOpenMenu(
                    openMenu === 'ribbon_layout_settings'
                      ? null
                      : 'ribbon_layout_settings'
                  )
                }
                className={`mc-ribbon-btn flex flex-col items-center justify-center px-2.5 py-0.5 ${
                  sheets.length === 0
                    ? 'opacity-30 grayscale pointer-events-none cursor-default'
                    : openMenu === 'ribbon_layout_settings'
                    ? 'mc-ribbon-btn-active cursor-pointer'
                    : 'cursor-pointer'
                }`}
              >
                <img src="/icons/maxcut/panel_settings.png" alt="" className="w-[18px] h-[18px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] flex items-center gap-1 ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>
                  <span>Layout Settings</span>
                  <span className="text-[8px] leading-none">▾</span>
                </span>
              </button>

              {openMenu === 'ribbon_layout_settings' && (
                <div className="absolute left-0 top-full mt-0.5 z-50 w-[195px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                  {/* Classic WinForms Left Icon Gutter */}
                  <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                  {[
                    'Optimization Method',
                    'Optimization Engine',
                    'Panel Labeling',
                    'Wastage Placement',
                    'Layout Grouping',
                    'Saw Kerf',
                    'Sheet Trim Settings',
                    'Font Settings',
                    'Text Settings',
                    'Line / Fill Settings',
                  ].map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        onOpenMaxCutSettings('layout', item);
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* First */}
            <button
              type="button"
              disabled={sheets.length === 0 || selectedSheetIndex <= 0}
              onClick={() => onSelectSheetIndex(0)}
              className="mc-ribbon-btn ml-2 flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-30 disabled:grayscale disabled:pointer-events-none cursor-pointer"
            >
              <img src="/icons/maxcut/button_first.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>First</span>
            </button>

            {/* Previous */}
            <button
              type="button"
              aria-keyshortcuts="ArrowLeft"
              disabled={sheets.length === 0 || selectedSheetIndex <= 0}
              onClick={() =>
                onSelectSheetIndex(Math.max(0, selectedSheetIndex - 1))
              }
              className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-30 disabled:grayscale disabled:pointer-events-none cursor-pointer"
            >
              <img src="/icons/maxcut/button_previous.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>Previous</span>
              {showShortcuts && <ShortcutBadge label="Left Arrow" />}
            </button>

            {/* Layout Selector Dropdown */}
            <select
              disabled={sheets.length === 0}
              value={selectedSheetIndex}
              onChange={(e) => onSelectSheetIndex(Number(e.target.value))}
              className={`w-[clamp(220px,22vw,400px)] h-[23px] border px-2 text-[11px] focus:outline-none ${
                sheets.length === 0
                  ? 'border-[#d8d8d8] bg-white text-[#bfbfbf]'
                  : 'border-[#8e8f8f] bg-white text-[#111]'
              }`}
            >
              {sheets.length === 0 ? (
                <option value={0}>No Layouts Generated</option>
              ) : (
                sheets.map((s, idx) => {
                  const mat = materials.find((m) => m.id === s.materialId);
                  const matDimStr = mat
                    ? `${formatDimension(mat.length, unit, true)} x ${formatDimension(
                        mat.width,
                        unit,
                        true
                      )} x ${formatDimension(mat.thickness, unit, true)}`
                    : '';
                  return (
                    <option key={s.id} value={idx}>
                      Layout {idx + 1} of {totalLayouts} (x{s.repeatCount}) -{' '}
                      {s.materialName} ({matDimStr})
                    </option>
                  );
                })
              )}
            </select>

            {/* Next */}
            <button
              type="button"
              aria-keyshortcuts="ArrowRight"
              disabled={sheets.length === 0 || selectedSheetIndex >= totalLayouts - 1}
              onClick={() =>
                onSelectSheetIndex(
                  Math.min(totalLayouts - 1, selectedSheetIndex + 1)
                )
              }
              className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-30 disabled:grayscale disabled:pointer-events-none cursor-pointer"
            >
              <img src="/icons/maxcut/button_next.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>Next</span>
              {showShortcuts && <ShortcutBadge label="Right Arrow" />}
            </button>

            {/* Last */}
            <button
              type="button"
              disabled={sheets.length === 0 || selectedSheetIndex >= totalLayouts - 1}
              onClick={() => onSelectSheetIndex(Math.max(0, totalLayouts - 1))}
              className="mc-ribbon-btn flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-30 disabled:grayscale disabled:pointer-events-none cursor-pointer"
            >
              <img src="/icons/maxcut/button_last.png" alt="" className="w-[18px] h-[18px] object-contain" />
              <span className={`text-[11px] leading-tight mt-[1px] ${sheets.length > 0 ? 'text-[#000]' : 'text-[#8c8c8c]'}`}>Last</span>
            </button>

            {/* Far-Right Addon Action: Send to Odoo (shown when Odoo Addon is enabled) */}
            {settings.odooAddon?.enabled && (
              <div className="ml-auto flex items-center gap-1.5 pl-2 border-l border-[#999]/60">
                <button
                  type="button"
                  onClick={() => onOpenSendToOdooModal?.()}
                  title={
                    jobDetails.odooLink?.orderName
                      ? `Send Job Summary to Odoo (${jobDetails.odooLink.orderName})`
                      : 'Link Quotation & Send Job Summary to Odoo'
                  }
                  className="mc-ribbon-btn flex flex-col items-center justify-center px-2.5 py-0.5 cursor-pointer"
                >
                  <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]">
                    <rect x="1.5" y="2.5" width="17" height="15" rx="3" fill="#714B67" />
                    <circle cx="7" cy="10" r="2.7" fill="none" stroke="#ffffff" strokeWidth="1.8" />
                    <path d="M11.5 10h4.5M14 7.5L16.5 10 14 12.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </svg>
                  <span className="text-[11px] leading-tight mt-[1px] text-[#714B67] font-semibold whitespace-nowrap">
                    {jobDetails.odooLink?.orderName
                      ? `Send to Odoo (${jobDetails.odooLink.orderName})`
                      : 'Send to Odoo'}
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* INPUT ITEMS AUTHENTIC 2-ZONE GLOSSY METALLIC TOOLSTRIP */
          <>
            <div className="mc-toolbar-strip flex-1 flex items-center gap-[2px] px-1.5 h-[42px] overflow-x-clip">
              {/* Classic WinForms Etched 5-Dot Gripper */}
              <div className="flex flex-col gap-[2px] pr-1.5 py-1 shrink-0">
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
              </div>

              {/* 1. Import ▾ (Authentic split dropdown arrow on right) */}
              <div className="relative flex items-center shrink-0">
                <button
                  type="button"
                  onClick={onImportCsvClick}
                  className="mc-ribbon-btn flex flex-col items-center justify-center px-2 py-0.5 cursor-pointer"
                >
                  <svg viewBox="0 0 20 20" className="w-[19px] h-[19px]">
                    <rect x="2.5" y="2.5" width="13" height="14" rx="1" fill="#f7fbff" stroke="#5a8fc2" strokeWidth="1.2" />
                    <path d="M2.5 6.5h13M7 6.5v10" stroke="#7aa8d6" strokeWidth="1" />
                    <path d="M11 3.5h4.5v4.5" fill="none" stroke="#3b7dc4" strokeWidth="1.2" />
                    <path d="M10.5 11.5h6.5m-2.5-2.5l2.5 2.5-2.5 2.5" fill="none" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-[11px] leading-tight text-[#000] mt-[1px]">Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'ribbon_import' ? null : 'ribbon_import')}
                  title="Import Options"
                  className="mc-ribbon-btn self-stretch px-[3px] flex items-center justify-center text-[8px] text-[#000] cursor-pointer"
                >
                  ▾
                </button>
                {openMenu === 'ribbon_import' && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-[235px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    {[
                      'Import from Cab Master',
                      'Import from CSV',
                      'Import from Excel (xlsx)',
                      'Import from KD Max (Poland) pre-v6.1',
                      'Import from KD Max (Poland) v6.1',
                      'Import from SketchUp',
                    ].map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => {
                          closeMenus();
                          onOpenImportInputItemsModal?.();
                        }}
                        className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                      >
                        {src}
                      </button>
                    ))}
                    <div className="my-1 ml-[28px] border-t border-[#d8d8d8]" />
                    <button
                      type="button"
                      onClick={() => { closeMenus(); onCombineJobClick?.(); }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      Combine Job (.mc3)...
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Add ▾ (Authentic 3D glossy green '+' orb + right dropdown arrow) */}
              <div className="relative flex items-center ml-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('input');
                    onOpenAddPanel();
                  }}
                  className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 cursor-pointer"
                >
                  {showShortcuts && (
                    <ShortcutBadge
                      label="Insert"
                      className="-top-2.5 left-1/2 -translate-x-1/2"
                    />
                  )}
                  <img src="/icons/maxcut/button_add.png" alt="" className="w-[19px] h-[19px] object-contain" />
                  <span className="text-[11px] leading-tight text-[#000] mt-[1px]">
                    Add
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'ribbon_add' ? null : 'ribbon_add')}
                  title="Add Item Type"
                  className="mc-ribbon-btn self-stretch px-[3px] flex items-center justify-center text-[8px] text-[#000] cursor-pointer"
                >
                  ▾
                </button>
                {openMenu === 'ribbon_add' && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-[160px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    <button
                      type="button"
                      onClick={() => { closeMenus(); setActiveTab('input'); onOpenAddPanel(); }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/panel.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Panel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { closeMenus(); setActiveTab('input'); onOpenAddEdging?.(); }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/edging.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Edging</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { closeMenus(); setActiveTab('input'); onOpenAddHardware?.(); }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/hardware.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Hardware</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { closeMenus(); setActiveTab('input'); onOpenAddLabour?.(); }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/labour.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Labor</span>
                    </button>
                    <div className="my-1 ml-[28px] border-t border-[#d8d8d8]" />
                    <button
                      type="button"
                      onClick={() => { closeMenus(); setActiveTab('input'); onOpenAddGroup?.(); }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/group.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Group</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 3. Edit */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={onEditSelectedPanel}
                className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-25 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Enter"
                    className="top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/about.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                  Edit
                </span>
              </button>

              {/* 4. Delete */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={onDeleteSelectedPanel}
                className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-25 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Delete"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/button_delete.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                  Delete
                </span>
              </button>

              {/* 5. Duplicate */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={onDuplicateSelectedPanel}
                className="mc-ribbon-btn relative ml-2 flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-25 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+D"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/copy.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                  Duplicate
                </span>
              </button>

              {/* 6. Cut */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (onCutSelectedPanel) onCutSelectedPanel();
                  else onDeleteSelectedPanel();
                }}
                className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-25 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+X"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/cut.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                  Cut
                </span>
              </button>

              {/* 7. Copy */}
              <button
                type="button"
                disabled={!hasSelectedPanel}
                onClick={() => {
                  if (onCopySelectedPanel) onCopySelectedPanel();
                  else onDuplicateSelectedPanel();
                }}
                className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-25 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+C"
                    className="top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/copy.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                  Copy
                </span>
              </button>

              {/* 8. Paste (Authentic yellow clipboard + white page PNG) */}
              <button
                type="button"
                onClick={() => {
                  if (onPastePanel) onPastePanel();
                  else if (hasSelectedPanel) onDuplicateSelectedPanel();
                }}
                className="mc-ribbon-btn relative flex flex-col items-center justify-center px-2 py-0.5 cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+V"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/paste.png" alt="" className="w-[19px] h-[19px] object-contain" />
                <span className="text-[11px] leading-tight text-[#000] mt-[1px]">Paste</span>
              </button>

              {/* 9. Optimize (wide spacing matching real MaxCut — no harsh vertical bar) */}
              <button
                type="button"
                disabled={!hasItems || isOptimizing}
                onClick={() => {
                  reOptimize();
                }}
                className={`mc-ribbon-btn relative ml-7 mr-3 flex flex-col items-center justify-center px-3 py-0.5 cursor-pointer shrink-0 ${
                  isOptimizing
                    ? 'border border-[#c5821b] bg-gradient-to-b from-[#fce09b] to-[#f2a93b] shadow-inner'
                    : 'disabled:opacity-30 disabled:grayscale disabled:pointer-events-none'
                }`}
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="F5"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <MaxCutLogo className="w-[19px] h-[19px] rounded-[1px]" />
                <span className={`text-[11px] leading-tight mt-[1px] ${!hasItems ? 'text-[#555] font-normal' : 'font-semibold text-[#000]'}`}>
                  Optimize
                </span>
              </button>

              {/* 10. Mass Changes */}
              <button
                type="button"
                disabled={!hasItems}
                onClick={onMassChangeMaterial}
                className="mc-ribbon-btn relative ml-3 flex flex-col items-center justify-center px-2 py-0.5 disabled:opacity-30 disabled:grayscale disabled:pointer-events-none cursor-pointer shrink-0"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+Shift+M"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                <img src="/icons/maxcut/sml_button_mass_change.png" alt="" className="w-[18px] h-[18px] object-contain" />
                <span className={`text-[11px] leading-tight whitespace-nowrap mt-[1px] ${hasItems ? 'text-[#000]' : 'text-[#555]'}`}>
                  Mass Changes
                </span>
              </button>

              {/* 11. Match Grain */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  disabled={!hasItems}
                  onClick={() =>
                    setOpenMenu(
                      openMenu === 'ribbon_match_grain' ? null : 'ribbon_match_grain'
                    )
                  }
                  className={`mc-ribbon-btn relative ml-2 flex items-center gap-1 px-2 py-0.5 ${
                    !hasItems
                      ? 'opacity-30 grayscale pointer-events-none cursor-default'
                      : openMenu === 'ribbon_match_grain'
                      ? 'mc-ribbon-btn-active cursor-pointer'
                      : 'cursor-pointer'
                  }`}
                >
                  {showShortcuts && (
                    <ShortcutBadge
                      label="Ctrl+G"
                      className="-top-2.5 left-2"
                    />
                  )}
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/grain_match.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className={`text-[11px] leading-tight whitespace-nowrap mt-[1px] font-normal ${hasItems ? 'text-[#000]' : 'text-[#555]'}`}>
                      Match Grain
                    </span>
                  </span>
                  <span className={`text-[7px] leading-none ${hasItems ? 'text-[#222]' : 'text-[#777]'}`}>▾</span>
                </button>

                {openMenu === 'ribbon_match_grain' && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-[240px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    {/* WinForms Left Icon Gutter */}
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />

                    {/* Match Grain on Selected Panels */}
                    <button
                      type="button"
                      disabled={!hasSelectedPanel}
                      onClick={() => {
                        closeMenus();
                        onMatchGrainClick?.();
                      }}
                      className="relative w-full flex items-center justify-between pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:border-transparent text-[#111]"
                    >
                      <span>Match Grain on Selected Panels</span>
                      <span className="text-[11px] text-[#555]">Ctrl+G</span>
                    </button>

                    {/* Edit Grain Match Group */}
                    <button
                      type="button"
                      disabled={!hasGrainMatchGroup}
                      onClick={() => {
                        closeMenus();
                        onEditGrainMatchGroup?.();
                      }}
                      className="relative w-full flex items-center justify-between pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer disabled:text-[#888] disabled:hover:bg-transparent disabled:hover:border-transparent disabled:cursor-default"
                    >
                      <span>Edit Grain Match Group</span>
                      <span className="text-[11px] text-[#888]">Ctrl+Shift+G</span>
                    </button>

                    {/* Manage Grain Match Groups */}
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onManageGrainMatchGroups?.();
                      }}
                      className="relative w-full flex items-center justify-between pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                    >
                      <span>Manage Grain Match Groups</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 12. Arrange Dropdown */}
              <div className="relative ml-2 shrink-0">
                <button
                  type="button"
                  disabled={!hasSelectedPanel}
                  onClick={() =>
                    setOpenMenu(openMenu === 'ribbon_arrange' ? null : 'ribbon_arrange')
                  }
                  className={`mc-ribbon-btn flex items-center gap-1 px-2 py-0.5 ${
                    !hasSelectedPanel
                      ? 'opacity-30 grayscale pointer-events-none cursor-default'
                      : openMenu === 'ribbon_arrange'
                        ? 'mc-ribbon-btn-active cursor-pointer'
                        : 'cursor-pointer'
                  }`}
                >
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/arrange.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className={`text-[11px] leading-tight mt-[1px] ${hasSelectedPanel ? 'text-[#000]' : 'text-[#555]'}`}>
                      Arrange
                    </span>
                  </span>
                  <span className={`text-[7px] leading-none ${hasSelectedPanel ? 'text-[#222]' : 'text-[#777]'}`}>▾</span>
                </button>
                {openMenu === 'ribbon_arrange' && hasSelectedPanel && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-56 border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    <button
                      type="button"
                      disabled={!canGroupSelected}
                      onClick={() => {
                        onGroupSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/groupitems.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Group</span>
                      <span className="text-[11px] text-[#555] ml-4">Ctrl+Num +</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canUngroupSelected}
                      onClick={() => {
                        onUngroupSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/ungroup.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Ungroup</span>
                      <span className="text-[11px] text-[#555] ml-4">Ctrl+Num -</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveOutSelected}
                      onClick={() => {
                        onMoveOutSelected?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_out.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Out</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Left</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveSelectedUp}
                      onClick={() => {
                        onMoveSelectedUp?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_up.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Up</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Up</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveSelectedDown}
                      onClick={() => {
                        onMoveSelectedDown?.();
                        closeMenus();
                      }}
                      className="relative w-full flex items-center justify-between text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] disabled:opacity-40 disabled:grayscale disabled:pointer-events-none cursor-pointer"
                    >
                      <img src="/icons/maxcut/move_down.png" alt="" className="absolute left-[5px] w-4 h-4 object-contain" />
                      <span>Move Down</span>
                      <span className="text-[11px] text-[#555] ml-4">Shift+Alt+Down</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 13. View Dropdown */}
              <div className="relative ml-1 shrink-0">
                <button
                  type="button"
                  disabled={!hasItems}
                  onClick={() => setOpenMenu(openMenu === 'ribbon_view' ? null : 'ribbon_view')}
                  className={`mc-ribbon-btn flex items-center gap-1 px-2 py-0.5 ${
                    !hasItems
                      ? 'opacity-30 grayscale pointer-events-none cursor-default'
                      : openMenu === 'ribbon_view'
                        ? 'mc-ribbon-btn-active cursor-pointer'
                        : 'cursor-pointer'
                  }`}
                >
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/view.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className={`text-[11px] leading-tight mt-[1px] ${hasItems ? 'text-[#000]' : 'text-[#555]'}`}>
                      View
                    </span>
                  </span>
                  <span className={`text-[7px] leading-none ${hasItems ? 'text-[#222]' : 'text-[#777]'}`}>▾</span>
                </button>
                {openMenu === 'ribbon_view' && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-56 border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('layout');
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      Optimized Sheets (Ctrl+3)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('summary');
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      Job Summary (Ctrl+4)
                    </button>
                    <div className="my-1 ml-[28px] border-t border-[#d8d8d8]" />
                    <button
                      type="button"
                      onClick={() => {
                        onToggleShortcuts();
                        closeMenus();
                      }}
                      className="relative w-full text-left pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      Toggle Keyboard Shortcuts
                    </button>
                  </div>
                )}
              </div>

              {/* Left Tray Overflow Thumb */}
              <div className="ml-auto h-[38px] w-[10px] border-l border-[#a2a2a2] bg-gradient-to-b from-[#f0f0f0] to-[#b8b8b8] flex flex-col items-center justify-end pb-1 shrink-0 select-none">
                <span className="text-[6px] leading-none text-[#333]">▾</span>
              </div>
            </div>

            {/* Right Metallic Toolbar Box: Materials | Library | Item Defaults (Hidden gracefully on narrow split widths like real MaxCut) */}
            <div className="mc-toolbar-strip hidden lg:flex items-center gap-1 pl-2 pr-0 h-[42px] shrink-0">
              <div className="flex flex-col gap-[2px] pr-1 py-1">
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
                <span className="w-[2px] h-[2px] bg-[#555] shadow-[1px_1px_0_#fff]" />
              </div>

              {/* Materials Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu(
                      openMenu === 'ribbon_materials' ? null : 'ribbon_materials'
                    )
                  }
                  className={`mc-ribbon-btn flex items-center gap-1 px-2 py-0.5 cursor-pointer ${
                    openMenu === 'ribbon_materials' ? 'mc-ribbon-btn-active' : ''
                  }`}
                >
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/sml_materials.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className="text-[11px] leading-tight text-[#000] mt-[1px] font-normal">
                      Materials
                    </span>
                  </span>
                  <span className="text-[7px] leading-none text-[#222]">▾</span>
                </button>

                {openMenu === 'ribbon_materials' && (
                  <div className="absolute left-0 top-full mt-0.5 z-50 w-[140px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    {/* WinForms Left Icon Gutter */}
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[28px] border-r border-[#dcdcdc] bg-[#efefef]" />

                    {/* Sheet */}
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenMaterialsDialog('sheets');
                      }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                    >
                      <img src="/icons/maxcut/panel.png" alt="" className="absolute left-[6px] w-4 h-4" />
                      <span>Sheet</span>
                    </button>

                    {/* Edging */}
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenMaterialsDialog('edging');
                      }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                    >
                      <img src="/icons/maxcut/edging.png" alt="" className="absolute left-[6px] w-4 h-4" />
                      <span>Edging</span>
                    </button>

                    {/* Hardware */}
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenMaterialsDialog('hardware');
                      }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                    >
                      <img src="/icons/maxcut/hardware.png" alt="" className="absolute left-[6px] w-4 h-4" />
                      <span>Hardware</span>
                    </button>

                    {/* Labor */}
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenMaterialsDialog('labour');
                      }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                    >
                      <img src="/icons/maxcut/labour.png" alt="" className="absolute left-[6px] w-4 h-4" />
                      <span>Labor</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Library Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu(
                      openMenu === 'ribbon_library' ? null : 'ribbon_library'
                    )
                  }
                  className={`mc-ribbon-btn flex items-center gap-1 px-2 py-0.5 cursor-pointer ${
                    openMenu === 'ribbon_library' ? 'mc-ribbon-btn-active' : ''
                  }`}
                  title="Library Actions (Ctrl+L)"
                >
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/library.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className="text-[11px] leading-tight text-[#000] mt-[1px]">Library</span>
                  </span>
                  <span className="text-[7px] leading-none text-[#222]">▾</span>
                </button>
                {openMenu === 'ribbon_library' && (
                  <div className="absolute right-0 top-full mt-0.5 z-50 w-[195px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[26px] border-r border-[#dcdcdc] bg-[#efefef]" />
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        setActiveTab('input');
                        onFocusLibraryClick?.();
                      }}
                      className="relative w-full flex items-center justify-between pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/library.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Filter Library</span>
                      <span className="text-[11px] text-[#555]">Ctrl+L</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMenus();
                        onOpenMaterialsDialog('sheets');
                      }}
                      className="relative w-full flex items-center pl-[34px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer"
                    >
                      <img src="/icons/maxcut/managelibrary.png" alt="" className="absolute left-[5px] w-4 h-4" />
                      <span>Manage Library...</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Item Defaults Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu(
                      openMenu === 'ribbon_item_defaults'
                        ? null
                        : 'ribbon_item_defaults'
                    )
                  }
                  className={`mc-ribbon-btn flex items-center gap-1 px-2 py-0.5 cursor-pointer ${
                    openMenu === 'ribbon_item_defaults' ? 'mc-ribbon-btn-active' : ''
                  }`}
                >
                  <span className="flex flex-col items-center justify-center">
                    <img src="/icons/maxcut/panel_settings.png" alt="" className="w-[18px] h-[18px] object-contain" />
                    <span className="text-[11px] leading-tight text-[#000] mt-[1px] font-normal">
                      Item Defaults
                    </span>
                  </span>
                  <span className="text-[7px] leading-none text-[#222]">▾</span>
                </button>

                {openMenu === 'ribbon_item_defaults' && (
                  <div className="absolute right-0 top-full mt-0.5 z-50 w-[170px] border border-[#8e8f8f] bg-[#f5f5f5] shadow-[2px_3px_8px_rgba(0,0,0,0.3)] py-1 text-[12px] text-[#111]">
                    {/* WinForms Left Icon Gutter */}
                    <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-[24px] border-r border-[#dcdcdc] bg-[#efefef]" />

                    {[
                      'Input Panel',
                      'Input Edging',
                      'Grooving Settings',
                      'Hole Settings',
                      'Unrecognized Item',
                    ].map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          closeMenus();
                          onOpenMaxCutSettings('item_defaults', item);
                        }}
                        className="relative w-full text-left pl-[30px] pr-3 py-1.5 hover:bg-[#b5d7f3] border border-transparent hover:border-[#0078d7] cursor-pointer text-[#111]"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Tray Overflow Thumb */}
              <div className="ml-1 h-[38px] w-[10px] border-l border-[#a2a2a2] bg-gradient-to-b from-[#f0f0f0] to-[#b8b8b8] flex flex-col items-center justify-end pb-1 shrink-0 select-none">
                <span className="text-[6px] leading-none text-[#333]">▾</span>
              </div>
            </div>
          </>
        )}
      </div>
      )}
    </header>
  );
};
