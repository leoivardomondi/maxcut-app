import React, { useEffect, useRef, useState } from 'react';
import { ProjectProvider, useProjectStore } from './store/useProjectStore';
import { TopToolbar } from './components/TopToolbar';
import { JobDetailsTab } from './components/JobDetailsTab';
import { InputItemsTab } from './components/InputItemsTab';
import { SheetLayoutTab } from './components/SheetLayoutTab';
import { OptimizationProcessing } from './components/OptimizationProcessing';
import { SummaryTab } from './components/SummaryTab';
import { AddPanelModal } from './components/AddPanelModal';
import { AddEdgingModal } from './components/AddEdgingModal';
import { AddHardwareModal } from './components/AddHardwareModal';
import { AddLabourModal } from './components/AddLabourModal';
import { AddGroupModal } from './components/AddGroupModal';
import { MaterialsDialog } from './components/MaterialsDialog';
import { OriginalMaxCutImportModal } from './components/OriginalMaxCutImportModal';
import { mergeMaterialLibrary } from './core/importMaterialMatching';
import {
  MaxCutSettingsDialog,
  SettingsDialogMode,
} from './components/MaxCutSettingsDialog';
import {
  ReportPrintModal,
  ReportPrintModalMode,
} from './components/ReportPrintModal';
import { MassChangeOption, MassChangesModal } from './components/MassChangesModal';
import { ChangeMaterialsModal } from './components/ChangeMaterialsModal';
import { ChangePanelEdgingModal } from './components/ChangePanelEdgingModal';
import { ChangeQuantitiesModal } from './components/ChangeQuantitiesModal';
import { ChangePanelSizesModal } from './components/ChangePanelSizesModal';
import { ChangePanelRotationModal } from './components/ChangePanelRotationModal';
import { GrainMatchGroupsModal } from './components/GrainMatchGroupsModal';
import { ImportInputItemsModal } from './components/ImportInputItemsModal';
import { ImportItemsCsvMappingModal } from './components/ImportItemsCsvMappingModal';
import { OptimizationMethodModal } from './components/OptimizationMethodModal';
import { OptimizationEngineModal } from './components/OptimizationEngineModal';
import { PanelOptimizationLabellingModal } from './components/PanelOptimizationLabellingModal';
import { WastagePlacementModal } from './components/WastagePlacementModal';
import { LayoutGroupingModal } from './components/LayoutGroupingModal';
import { SawKerfModal } from './components/SawKerfModal';
import { FontSettingsModal } from './components/FontSettingsModal';
import { TextSettingsModal } from './components/TextSettingsModal';
import { LineFillSettingsModal } from './components/LineFillSettingsModal';
import { SetupWizardModal } from './components/SetupWizardModal';
import { CurrencySettingsModal } from './components/CurrencySettingsModal';
import { PanelDefaultsModal } from './components/PanelDefaultsModal';
import { ExportInputItemsModal } from './components/ExportInputItemsModal';
import { ExportLayoutsModal } from './components/ExportLayoutsModal';
import { SendToMachineModal, MachineExportFormat } from './components/SendToMachineModal';
import { SaveUnsavedChangesModal } from './components/SaveUnsavedChangesModal';
import { CustomerSelectorModal } from './components/CustomerSelectorModal';
import { OdooAddonModal } from './components/OdooAddonModal';
import { SendToOdooModal } from './components/SendToOdooModal';
import { BoardGrainConfirmModal } from './components/BoardGrainConfirmModal';
import { DesktopUpdatesModal } from './components/DesktopUpdatesModal';
import {
  checkGithubReleaseUpdate,
  getSkippedUpdateVersion,
  markAutoUpdateChecked,
  shouldRunAutoUpdateCheck,
  type GithubReleaseCheckResult,
} from './core/githubUpdates';
import { generateSheetDxf, DxfExportOptions } from './core/dxfExporter';
import { renderSheetToPngBlob } from './core/pngExporter';
import {
  exportInputItemsToXlsx,
  parseXlsxFileToCsv,
  downloadFilesAsZip,
} from './core/excelIo';
import {
  isDesktopHost,
  desktopSaveFile,
  desktopSaveFileAs,
  desktopOpenFile,
  desktopOpenFileByPath,
  desktopGetInitialFile,
  DesktopOpenResult,
  desktopConfirmCloseReady,
  desktopUpdateRequest,
} from './core/desktopBridge';
import JSZip from 'jszip';
import { formatDimension } from './core/units';
import { computeJobCosting } from './core/costingEngine';
import { formatCurrency } from './core/currency';
import { withoutOdooAddon } from './core/odooProfile';
import {
  CustomerRecord,
  EdgingInputItem,
  GrainDirection,
  GroupItem,
  HardwareItem,
  LabourItem,
  PanelItem,
} from './core/types';

const MainWorkspace: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    isDirty,
    markJobSaved,
    currentFilePath,
    clearNewProject,
    unit,
    setUnit,
    materials,
    setMaterials,
    edgingMaterials,
    setEdgingMaterials,
    hardwareCatalog,
    setHardwareCatalog,
    labourCatalog,
    setLabourCatalog,
    panels,
    setPanels,
    edgingItems,
    setEdgingItems,
    hardware,
    setHardware,
    labour,
    setLabour,
    groups,
    setGroups,
    libraryItems,
    setLibraryItems,
    jobDetails,
    setJobDetails,
    settings,
    setSettings,
    customers,
    setCustomers,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    selectedItem,
    setSelectedItem,
    selectedIds,
    setSelectedIds,
    undo,
    redo,
    combineProjectData,
    optimizationResult,
    selectedSheetIndex,
    setSelectedSheetIndex,
    isOptimizationStale,
    isOptimizing,
    reOptimize,
    exportProjectMc3Xml,
    importProjectJson,
    importInputItems,
  } = useProjectStore();

  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [addPanelModalOpen, setAddPanelModalOpen] = useState(false);
  const [editingPanel, setEditingPanel] = useState<PanelItem | null>(null);
  const [reOptimizePromptOpen, setReOptimizePromptOpen] = useState(false);
  const reOptimizePromptDismissedRef = useRef(false);

  const [addEdgingModalOpen, setAddEdgingModalOpen] = useState(false);
  const [editingEdgingItem, setEditingEdgingItem] = useState<EdgingInputItem | null>(null);

  const [addHardwareModalOpen, setAddHardwareModalOpen] = useState(false);
  const [editingHardwareItem, setEditingHardwareItem] = useState<HardwareItem | null>(null);

  const [addLabourModalOpen, setAddLabourModalOpen] = useState(false);
  const [editingLabourItem, setEditingLabourItem] = useState<LabourItem | null>(null);

  const [addGroupModalOpen, setAddGroupModalOpen] = useState(false);
  const [editingGroupItem, setEditingGroupItem] = useState<GroupItem | null>(null);

  const [materialsDialogOpen, setMaterialsDialogOpen] = useState(false);
  const [originalMaxCutImportOpen, setOriginalMaxCutImportOpen] = useState(false);
  const [sheetMaterialToEdit, setSheetMaterialToEdit] = useState<string>();
  const [dialogSection, setDialogSection] = useState<
    'sheets' | 'edging' | 'hardware' | 'labour' | 'settings'
  >('sheets');

  // MaxCut Settings Dialog state
  const [settingsMode, setSettingsMode] = useState<SettingsDialogMode>(null);
  const [settingsSubTab, setSettingsSubTab] = useState<string | undefined>(
    undefined
  );

  // Labels & Reports Print Modal state
  const [reportPrintMode, setReportPrintMode] =
    useState<ReportPrintModalMode>(null);
  const [reportPrintInitialTab, setReportPrintInitialTab] = useState<
    'single' | 'batch'
  >('single');

  // Mass Changes Modal state
  const [massChangesModalOpen, setMassChangesModalOpen] = useState(false);
  const [massChangesInitialSection, setMassChangesInitialSection] = useState<MassChangeOption | null>(null);
  const [changeMaterialsModalOpen, setChangeMaterialsModalOpen] = useState(false);
  const [changePanelEdgingModalOpen, setChangePanelEdgingModalOpen] = useState(false);
  const [changeQuantitiesModalOpen, setChangeQuantitiesModalOpen] = useState(false);
  const [changePanelSizesModalOpen, setChangePanelSizesModalOpen] = useState(false);
  const [changePanelRotationModalOpen, setChangePanelRotationModalOpen] = useState(false);
  const [grainMatchGroupsModalOpen, setGrainMatchGroupsModalOpen] = useState(false);
  const [editingGrainGroupName, setEditingGrainGroupName] = useState<string | null>(null);
  const [importInputItemsModalOpen, setImportInputItemsModalOpen] = useState(false);
  const [importItemsCsvMappingModalOpen, setImportItemsCsvMappingModalOpen] = useState(false);
  const [importCsvContent, setImportCsvContent] = useState<string>('');
  const [optimizationMethodModalOpen, setOptimizationMethodModalOpen] = useState(false);
  const [optimizationEngineModalOpen, setOptimizationEngineModalOpen] = useState(false);
  const [panelLabellingModalOpen, setPanelLabellingModalOpen] = useState(false);
  const [wastagePlacementModalOpen, setWastagePlacementModalOpen] = useState(false);
  const [layoutGroupingModalOpen, setLayoutGroupingModalOpen] = useState(false);
  const [sawKerfModalOpen, setSawKerfModalOpen] = useState(false);
  const [fontSettingsModalOpen, setFontSettingsModalOpen] = useState(false);
  const [textSettingsModalOpen, setTextSettingsModalOpen] = useState(false);
  const [lineFillSettingsModalOpen, setLineFillSettingsModalOpen] = useState(false);
  const [setupWizardModalOpen, setSetupWizardModalOpen] = useState(false);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [panelDefaultsModalOpen, setPanelDefaultsModalOpen] = useState(false);
  const [exportInputItemsModalOpen, setExportInputItemsModalOpen] = useState(false);
  const [exportLayoutsModalOpen, setExportLayoutsModalOpen] = useState(false);
  const [sendToMachineModalOpen, setSendToMachineModalOpen] = useState(false);
  const [customerSelectorOpen, setCustomerSelectorOpen] = useState(false);
  const [odooAddonModalOpen, setOdooAddonModalOpen] = useState(false);
  const [sendToOdooModalOpen, setSendToOdooModalOpen] = useState(false);
  const [desktopUpdateMode, setDesktopUpdateMode] = useState<'check' | 'about' | null>(null);
  const [autoGithubUpdate, setAutoGithubUpdate] = useState<GithubReleaseCheckResult | null>(null);
  const [pendingOdooSaveName, setPendingOdooSaveName] = useState<string | null>(null);

  // Automatic background startup check for newer GitHub Releases (in-app update popup)
  useEffect(() => {
    if (!shouldRunAutoUpdateCheck()) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          let currentVersion = new URLSearchParams(window.location.search).get('appVersion') || '';
          if (isDesktopHost()) {
            const info = await desktopUpdateRequest('getDesktopInfo');
            if (!active) return;
            if (info.ok && info.version) currentVersion = info.version;
          }
          if (!currentVersion) return;
          const result = await checkGithubReleaseUpdate(currentVersion);
          if (!active) return;
          markAutoUpdateChecked();
          if (result.isUpdateAvailable && result.latestVersion !== getSkippedUpdateVersion()) {
            setAutoGithubUpdate(result);
            setDesktopUpdateMode('check');
          }
        } catch {
          // Silently ignore network/offline errors on background startup check.
        }
      })();
    }, 3500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const handleAutoSaveOdooNamedJob = async (suggestedName: string) => {
    const cleanName = suggestedName.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleanName) return;
    const mc3Xml = exportProjectMc3Xml();
    try {
      if (isDesktopHost()) {
        if (currentFilePath) {
          const dir = currentFilePath.replace(/[\\/][^\\/]+$/, '');
          const targetPath = `${dir}\\${cleanName}.mc3`;
          const res = await desktopSaveFile(targetPath, mc3Xml);
          if (res.ok) {
            markJobSaved(res.filePath || targetPath, `${cleanName}.mc3`);
            return;
          }
        }
        // Fallback: store named snapshot in localStorage when no folder is open yet
        localStorage.setItem(`maxcut_autosave_${cleanName}`, mc3Xml);
      } else {
        localStorage.setItem(`maxcut_autosave_${cleanName}`, mc3Xml);
      }
    } catch {
      // Non-blocking auto-save
    }
  };

  // Wait for the link/name/sync-ID state updates to render before exporting.
  useEffect(() => {
    if (!pendingOdooSaveName) return;
    setPendingOdooSaveName(null);
    void handleAutoSaveOdooNamedJob(pendingOdooSaveName);
  }, [pendingOdooSaveName]);

  const handleSelectCustomer = (customer: CustomerRecord) => {
    setJobDetails((prev) => ({
      ...prev,
      customerName: customer.name,
      contactPerson: customer.contactPerson || customer.name,
      email: customer.email || '',
      phone: customer.phone || '',
      cell: customer.cell || '',
      faxNo: customer.faxNo || '',
      address: customer.address || '',
      taxRegistrationNo: customer.taxRegistrationNo || '',
      deliveryAddress1: customer.deliveryAddress1 || prev.deliveryAddress1,
      deliveryAddress2: customer.deliveryAddress2 || prev.deliveryAddress2,
      areaName: customer.areaName || prev.areaName,
      areaCode: customer.areaCode || prev.areaCode,
      province: customer.province || prev.province,
      country: customer.country || prev.country,
      gpsCoords: customer.gpsCoords || prev.gpsCoords,
    }));
    setCustomerSelectorOpen(false);
  };

  // Save As Modal state & pending action after Save As finishes
  const [saveAsModalOpen, setSaveAsModalOpen] = useState(false);
  const [saveAsName, setSaveAsName] = useState('New Job');
  const [pendingAfterSaveAs, setPendingAfterSaveAs] = useState<'new' | 'open' | 'exit' | null>(null);
  const saveAsInputRef = useRef<HTMLInputElement | null>(null);
  const combineFileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreBackupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const runningVersion = new URLSearchParams(window.location.search).get('appVersion');
    document.title = `MaxCut Business Edition${runningVersion ? ` ${runningVersion}` : ''} ${
      isDirty ? '*' : ''
    }(${jobDetails.jobName || 'New Job'})`;
  }, [isDirty, jobDetails.jobName]);

  // Optimized Sheets view state
  const [zoom, setZoom] = useState(1);
  const [rotateLayout, setRotateLayout] = useState(false);
  const [flipLayout, setFlipLayout] = useState(false);

  // Keyboard shortcuts badge overlay & clipboard state
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [clipboardPanel, setClipboardPanel] = useState<PanelItem | null>(null);

  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const libraryFilterInputRef = useRef<HTMLInputElement>(null);

  const selectedPanel =
    panels.find((p) => p.id === selectedPanelId) ??
    (selectedItem?.kind === 'panel' ? panels.find((p) => p.id === selectedItem.id) ?? null : null);

  const hasAnySelection = Boolean(selectedItem || selectedPanel);

  const handleOpenMaterialsDialog = (
    section: 'sheets' | 'edging' | 'hardware' | 'labour' | 'settings' = 'sheets',
    materialId?: string,
  ) => {
    setDialogSection(section);
    setSheetMaterialToEdit(materialId);
    setMaterialsDialogOpen(true);
  };

  const handleOpenMaxCutSettings = (mode: SettingsDialogMode, subTab?: string) => {
    if (mode === 'wizard') {
      setSetupWizardModalOpen(true);
      return;
    }
    if (mode === 'currency') {
      setCurrencyModalOpen(true);
      return;
    }
    if (mode === 'item_defaults' && subTab === 'Input Panel') {
      setPanelDefaultsModalOpen(true);
      return;
    }
    if (mode === 'layout') {
      if (subTab === 'Optimization Method') {
        setOptimizationMethodModalOpen(true);
        return;
      }
      if (subTab === 'Optimization Engine') {
        setOptimizationEngineModalOpen(true);
        return;
      }
      if (
        subTab === 'Panel Labelling' ||
        subTab === 'Panel Optimization Labelling' ||
        subTab === 'Panel Labeling'
      ) {
        setPanelLabellingModalOpen(true);
        return;
      }
      if (subTab === 'Wastage Placement') {
        setWastagePlacementModalOpen(true);
        return;
      }
      if (subTab === 'Layout Grouping') {
        setLayoutGroupingModalOpen(true);
        return;
      }
      if (subTab === 'Saw Kerf') {
        setSawKerfModalOpen(true);
        return;
      }
      if (subTab === 'Font Settings') {
        setFontSettingsModalOpen(true);
        return;
      }
      if (subTab === 'Text Settings') {
        setTextSettingsModalOpen(true);
        return;
      }
      if (
        subTab === 'Line / Fill Settings' ||
        subTab === 'Line Fill Settings' ||
        subTab === 'Line / Fill'
      ) {
        setLineFillSettingsModalOpen(true);
        return;
      }
    }
    setSettingsMode(mode);
    setSettingsSubTab(subTab);
  };

  const handleOpenAddPanel = () => {
    setEditingPanel(null);
    setAddPanelModalOpen(true);
  };

  const handleEditSelectedPanel = () => {
    if (selectedItem?.kind === 'edging') {
      const it = edgingItems.find((x) => x.id === selectedItem.id);
      if (it) {
        setEditingEdgingItem(it);
        setAddEdgingModalOpen(true);
      }
      return;
    }
    if (selectedItem?.kind === 'hardware') {
      const it = hardware.find((x) => x.id === selectedItem.id);
      if (it) {
        setEditingHardwareItem(it);
        setAddHardwareModalOpen(true);
      }
      return;
    }
    if (selectedItem?.kind === 'labour') {
      const it = labour.find((x) => x.id === selectedItem.id);
      if (it) {
        setEditingLabourItem(it);
        setAddLabourModalOpen(true);
      }
      return;
    }
    if (!selectedPanel) return;
    setEditingPanel(selectedPanel);
    setAddPanelModalOpen(true);
  };

  const handleDeleteSelectedPanel = () => {
    if (selectedItem?.kind === 'edging') {
      setEdgingItems((prev) => prev.filter((x) => x.id !== selectedItem.id));
      setSelectedItem(null);
      return;
    }
    if (selectedItem?.kind === 'hardware') {
      setHardware((prev) => prev.filter((x) => x.id !== selectedItem.id));
      setSelectedItem(null);
      return;
    }
    if (selectedItem?.kind === 'labour') {
      setLabour((prev) => prev.filter((x) => x.id !== selectedItem.id));
      setSelectedItem(null);
      return;
    }
    if (selectedItem?.kind === 'group') {
      setPanels((prev) => prev.map((p) => (p.groupId === selectedItem.id ? { ...p, groupId: undefined } : p)));
      setGroups((prev) => prev.filter((g) => g.id !== selectedItem.id));
      setSelectedItem(null);
      return;
    }
    if (!selectedPanel) return;
    setPanels((prev) => prev.filter((p) => p.id !== selectedPanel.id));
    setSelectedPanelId(null);
    setSelectedItem(null);
  };

  const handleToggleExcludeSelected = () => {
    if (selectedItem?.kind === 'edging') {
      setEdgingItems((prev) =>
        prev.map((x) => (x.id === selectedItem.id ? { ...x, enabled: x.enabled === false ? true : false } : x))
      );
      return;
    }
    if (selectedItem?.kind === 'hardware') {
      setHardware((prev) =>
        prev.map((x) => (x.id === selectedItem.id ? { ...x, enabled: x.enabled === false ? true : false } : x))
      );
      return;
    }
    if (selectedItem?.kind === 'labour') {
      setLabour((prev) =>
        prev.map((x) => (x.id === selectedItem.id ? { ...x, enabled: x.enabled === false ? true : false } : x))
      );
      return;
    }
    if (selectedItem?.kind === 'group') {
      setGroups((prev) =>
        prev.map((g) => (g.id === selectedItem.id ? { ...g, enabled: !g.enabled } : g))
      );
      return;
    }
    if (!selectedPanel) return;
    setPanels((prev) =>
      prev.map((p) => (p.id === selectedPanel.id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const handleMoveSelected = (direction: -1 | 1) => {
    if (selectedPanel) {
      setPanels((prev) => {
        const idx = prev.findIndex((p) => p.id === selectedPanel.id);
        if (idx < 0) return prev;
        const target = idx + direction;
        if (target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        const [moved] = next.splice(idx, 1);
        next.splice(target, 0, moved);
        return next;
      });
      return;
    }
    if (selectedItem?.kind === 'group') {
      setGroups((prev) => {
        const idx = prev.findIndex((g) => g.id === selectedItem.id);
        if (idx < 0) return prev;
        const target = idx + direction;
        if (target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        const [moved] = next.splice(idx, 1);
        next.splice(target, 0, moved);
        return next;
      });
    }
  };

  const canGroupSelected = Boolean(hasAnySelection || selectedIds.length > 0);
  const canUngroupSelected = selectedItem?.kind === 'group';
  const canMoveOutSelected = Boolean(
    selectedPanel?.groupId ||
      (selectedItem?.kind === 'group' &&
        groups.find((g) => g.id === selectedItem.id)?.parentGroupId) ||
      (selectedItem?.kind === 'edging' &&
        edgingItems.find((e) => e.id === selectedItem.id)?.groupId) ||
      (selectedItem?.kind === 'hardware' &&
        hardware.find((h) => h.id === selectedItem.id)?.groupId) ||
      (selectedItem?.kind === 'labour' &&
        labour.find((l) => l.id === selectedItem.id)?.groupId)
  );
  const selectedPanelIndex = selectedPanel
    ? panels.findIndex((p) => p.id === selectedPanel.id)
    : -1;
  const selectedGroupIndex =
    selectedItem?.kind === 'group'
      ? groups.findIndex((g) => g.id === selectedItem.id)
      : -1;
  const canMoveSelectedUp =
    selectedPanelIndex > 0 || selectedGroupIndex > 0;
  const canMoveSelectedDown =
    (selectedPanelIndex >= 0 && selectedPanelIndex < panels.length - 1) ||
    (selectedGroupIndex >= 0 && selectedGroupIndex < groups.length - 1);

  const handleGroupSelected = () => {
    if (!canGroupSelected) return;
    const newGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newGroupName = `Group ${groups.length + 1}`;
    const targetPanelIds =
      selectedIds.length > 0
        ? selectedIds
        : selectedPanel
          ? [selectedPanel.id]
          : [];

    if (targetPanelIds.length > 0) {
      const targetPanels = panels.filter((p) => targetPanelIds.includes(p.id));
      const firstParent = targetPanels[0]?.groupId;
      const sharedParent =
        firstParent && targetPanels.every((p) => p.groupId === firstParent)
          ? firstParent
          : undefined;
      setGroups((prev) => [
        ...prev,
        {
          id: newGroupId,
          name: newGroupName,
          quantity: 1,
          enabled: true,
          useForDescendantGroupName: true,
          parentGroupId: sharedParent,
        },
      ]);
      setPanels((prev) =>
        prev.map((p) =>
          targetPanelIds.includes(p.id)
            ? { ...p, groupId: newGroupId, groupTag: newGroupName }
            : p
        )
      );
      setSelectedIds([]);
      setSelectedItem({ kind: 'group', id: newGroupId });
      setSelectedPanelId(null);
      return;
    }

    if (selectedItem?.kind === 'group') {
      const targetGrp = groups.find((g) => g.id === selectedItem.id);
      if (!targetGrp) return;
      setGroups((prev) => [
        ...prev.map((g) =>
          g.id === targetGrp.id ? { ...g, parentGroupId: newGroupId } : g
        ),
        {
          id: newGroupId,
          name: newGroupName,
          quantity: 1,
          enabled: true,
          useForDescendantGroupName: true,
          parentGroupId: targetGrp.parentGroupId,
        },
      ]);
      setSelectedItem({ kind: 'group', id: newGroupId });
      return;
    }

    if (selectedItem?.kind === 'edging') {
      const it = edgingItems.find((x) => x.id === selectedItem.id);
      if (!it) return;
      setGroups((prev) => [
        ...prev,
        {
          id: newGroupId,
          name: newGroupName,
          quantity: 1,
          enabled: true,
          useForDescendantGroupName: true,
          parentGroupId: it.groupId,
        },
      ]);
      setEdgingItems((prev) =>
        prev.map((x) => (x.id === it.id ? { ...x, groupId: newGroupId } : x))
      );
      setSelectedItem({ kind: 'group', id: newGroupId });
      return;
    }

    if (selectedItem?.kind === 'hardware') {
      const it = hardware.find((x) => x.id === selectedItem.id);
      if (!it) return;
      setGroups((prev) => [
        ...prev,
        {
          id: newGroupId,
          name: newGroupName,
          quantity: 1,
          enabled: true,
          useForDescendantGroupName: true,
          parentGroupId: it.groupId,
        },
      ]);
      setHardware((prev) =>
        prev.map((x) => (x.id === it.id ? { ...x, groupId: newGroupId } : x))
      );
      setSelectedItem({ kind: 'group', id: newGroupId });
      return;
    }

    if (selectedItem?.kind === 'labour') {
      const it = labour.find((x) => x.id === selectedItem.id);
      if (!it) return;
      setGroups((prev) => [
        ...prev,
        {
          id: newGroupId,
          name: newGroupName,
          quantity: 1,
          enabled: true,
          useForDescendantGroupName: true,
          parentGroupId: it.groupId,
        },
      ]);
      setLabour((prev) =>
        prev.map((x) => (x.id === it.id ? { ...x, groupId: newGroupId } : x))
      );
      setSelectedItem({ kind: 'group', id: newGroupId });
    }
  };

  const handleUngroupSelected = () => {
    if (selectedItem?.kind !== 'group') return;
    const grp = groups.find((g) => g.id === selectedItem.id);
    if (!grp) return;
    const nextParentId = grp.parentGroupId;
    const nextParentName = nextParentId
      ? groups.find((g) => g.id === nextParentId)?.name || ''
      : '';
    setPanels((prev) =>
      prev.map((p) =>
        p.groupId === grp.id
          ? { ...p, groupId: nextParentId, groupTag: nextParentName }
          : p
      )
    );
    setEdgingItems((prev) =>
      prev.map((e) => (e.groupId === grp.id ? { ...e, groupId: nextParentId } : e))
    );
    setHardware((prev) =>
      prev.map((h) => (h.groupId === grp.id ? { ...h, groupId: nextParentId } : h))
    );
    setLabour((prev) =>
      prev.map((l) => (l.groupId === grp.id ? { ...l, groupId: nextParentId } : l))
    );
    setGroups((prev) =>
      prev
        .filter((g) => g.id !== grp.id)
        .map((g) =>
          g.parentGroupId === grp.id ? { ...g, parentGroupId: nextParentId } : g
        )
    );
    setSelectedItem(null);
  };

  const handleMoveOutSelected = () => {
    if (!canMoveOutSelected) return;
    if (selectedPanel?.groupId) {
      const currentGrp = groups.find((g) => g.id === selectedPanel.groupId);
      const nextParentId = currentGrp?.parentGroupId;
      const nextParentName = nextParentId
        ? groups.find((g) => g.id === nextParentId)?.name || ''
        : '';
      setPanels((prev) =>
        prev.map((p) =>
          p.id === selectedPanel.id
            ? { ...p, groupId: nextParentId, groupTag: nextParentName }
            : p
        )
      );
      return;
    }
    if (selectedItem?.kind === 'group') {
      const currentGrp = groups.find((g) => g.id === selectedItem.id);
      if (!currentGrp?.parentGroupId) return;
      const parentGrp = groups.find((g) => g.id === currentGrp.parentGroupId);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === currentGrp.id
            ? { ...g, parentGroupId: parentGrp?.parentGroupId }
            : g
        )
      );
      return;
    }
    if (selectedItem?.kind === 'edging') {
      const it = edgingItems.find((x) => x.id === selectedItem.id);
      if (!it?.groupId) return;
      const currentGrp = groups.find((g) => g.id === it.groupId);
      setEdgingItems((prev) =>
        prev.map((x) =>
          x.id === it.id ? { ...x, groupId: currentGrp?.parentGroupId } : x
        )
      );
      return;
    }
    if (selectedItem?.kind === 'hardware') {
      const it = hardware.find((x) => x.id === selectedItem.id);
      if (!it?.groupId) return;
      const currentGrp = groups.find((g) => g.id === it.groupId);
      setHardware((prev) =>
        prev.map((x) =>
          x.id === it.id ? { ...x, groupId: currentGrp?.parentGroupId } : x
        )
      );
      return;
    }
    if (selectedItem?.kind === 'labour') {
      const it = labour.find((x) => x.id === selectedItem.id);
      if (!it?.groupId) return;
      const currentGrp = groups.find((g) => g.id === it.groupId);
      setLabour((prev) =>
        prev.map((x) =>
          x.id === it.id ? { ...x, groupId: currentGrp?.parentGroupId } : x
        )
      );
    }
  };

  const handleDuplicateSelectedPanel = (count = 1) => {
    const safeCount = Math.max(1, Math.min(50, count));
    if (selectedItem?.kind === 'edging') {
      const src = edgingItems.find((x) => x.id === selectedItem.id);
      if (!src) return;
      const copies = Array.from({ length: safeCount }, (_, i) => ({
        ...src,
        id: `edg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} (Copy)`,
      }));
      setEdgingItems((prev) => [...prev, ...copies]);
      return;
    }
    if (selectedItem?.kind === 'hardware') {
      const src = hardware.find((x) => x.id === selectedItem.id);
      if (!src) return;
      const copies = Array.from({ length: safeCount }, (_, i) => ({
        ...src,
        id: `hw-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} (Copy)`,
      }));
      setHardware((prev) => [...prev, ...copies]);
      return;
    }
    if (selectedItem?.kind === 'labour') {
      const src = labour.find((x) => x.id === selectedItem.id);
      if (!src) return;
      const copies = Array.from({ length: safeCount }, (_, i) => ({
        ...src,
        id: `lab-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} (Copy)`,
      }));
      setLabour((prev) => [...prev, ...copies]);
      return;
    }
    if (!selectedPanel) return;
    const copies: PanelItem[] = Array.from({ length: safeCount }, (_, i) => ({
      ...JSON.parse(JSON.stringify(selectedPanel)),
      id: `panel-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      name: selectedPanel.name ? `${selectedPanel.name} (Copy${safeCount > 1 ? ` ${i + 1}` : ''})` : '',
    }));
    setPanels((prev) => [...prev, ...copies]);
    setSelectedPanelId(copies[copies.length - 1].id);
    setSelectedItem({ kind: 'panel', id: copies[copies.length - 1].id });
  };

  const handleMultiplyDuplicateSelected = () => {
    if (!hasAnySelection) return;
    const raw = window.prompt('How many duplicate copies would you like to create?', '2');
    if (!raw) return;
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 1) return;
    handleDuplicateSelectedPanel(n);
  };

  const handleCutSelectedPanel = () => {
    if (!selectedPanel) return;
    setClipboardPanel(JSON.parse(JSON.stringify(selectedPanel)));
    setPanels((prev) => prev.filter((p) => p.id !== selectedPanel.id));
    setSelectedPanelId(null);
    setSelectedItem(null);
  };

  const handleCopySelectedPanel = () => {
    if (!selectedPanel) return;
    setClipboardPanel(JSON.parse(JSON.stringify(selectedPanel)));
  };

  const handlePastePanel = () => {
    const source = clipboardPanel ?? selectedPanel;
    if (!source) return;
    const pasted: PanelItem = {
      ...JSON.parse(JSON.stringify(source)),
      id: `panel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setPanels((prev) => [...prev, pasted]);
    setSelectedPanelId(pasted.id);
    setSelectedItem({ kind: 'panel', id: pasted.id });
  };

  const handleMatchGrainOnSelected = () => {
    if (!selectedPanel) return;
    const nextGrain: GrainDirection =
      selectedPanel.grain === 'length'
        ? 'width'
        : selectedPanel.grain === 'width'
        ? 'none'
        : 'length';
    setPanels((prev) =>
      prev.map((p) =>
        p.id === selectedPanel.id ? { ...p, grain: nextGrain, rotationMode: nextGrain === 'none' ? 'always_allow' : nextGrain === 'width' ? 'force_rotated' : 'never_rotate' } : p
      )
    );
  };

  const handleEditGrainMatchGroup = () => {
    if (!selectedPanel?.grainMatchGroup) return;
    setEditingGrainGroupName(selectedPanel.grainMatchGroup);
    setGrainMatchGroupsModalOpen(true);
  };

  const handleManageGrainMatchGroups = () => {
    setEditingGrainGroupName(selectedPanel?.grainMatchGroup || null);
    setGrainMatchGroupsModalOpen(true);
  };

  const handleMassChangeMaterial = () => {
    setMassChangesInitialSection(null);
    setMassChangesModalOpen(true);
  };

  const downloadProjectFileWithName = (name: string) => {
    const cleanName = name.trim() || '244';
    const cleanBase = cleanName.replace(/\.mc3$/i, '').replace(/\.xml$/i, '').replace(/\.json$/i, '');
    markJobSaved(cleanBase);
    const xml = exportProjectMc3Xml();
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cleanBase.replace(/\s+/g, '_')}.mc3`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const executePendingPostSaveAction = (action: 'new' | 'open' | 'exit' | null) => {
    if (action === 'new') {
      clearNewProject();
    } else if (action === 'open') {
      if (isDesktopHost()) {
        void openProjectViaDesktopHost();
      } else {
        setTimeout(() => jsonFileInputRef.current?.click(), 120);
      }
    } else if (action === 'exit') {
      if (isDesktopHost()) {
        desktopConfirmCloseReady(true);
      } else {
        window.close();
      }
    }
  };

  const applyDesktopOpenResult = async (res: DesktopOpenResult) => {
    if (!res.ok || res.canceled || !res.content) return;
    let text = res.content;
    if (res.isBase64) {
      try {
        const zip = await JSZip.loadAsync(res.content, { base64: true });
        const entry = Object.values(zip.files).find(
          (f) => !f.dir && /\.(mc3|mcx|xml|json)$/i.test(f.name)
        );
        if (entry) {
          text = (await entry.async('string')).trim();
        }
      } catch {
        alert('Could not unpack .mcpack archive.');
        return;
      }
    }
    const baseName = (res.fileName || 'MaxCut_Job')
      .replace(/\.mc3\.json$/i, '')
      .replace(/\.maxcut\.json$/i, '')
      .replace(/\.mcpack$/i, '')
      .replace(/\.mc3$/i, '')
      .replace(/\.json$/i, '')
      .replace(/\.xml$/i, '');
    const imported = await importProjectJson(text.trim(), baseName, res.filePath);
      if (imported.canceled) return;
    if (!imported.ok) {
      alert(imported.error || 'Could not open MaxCut project file (.mc3).');
    } else {
      markJobSaved(baseName, res.filePath ?? null);
      setActiveTab('input');
    }
  };

  const openProjectViaDesktopHost = async () => {
    const res = await desktopOpenFile();
    await applyDesktopOpenResult(res);
  };

  const handleOpenRecentFile = async (filePath: string) => {
    if (isDesktopHost() && filePath) {
      const res = await desktopOpenFileByPath(filePath);
      if (res.ok && res.content) {
        await applyDesktopOpenResult(res);
        return;
      }
      alert(res.error || `Could not open file: ${filePath}`);
      return;
    }
    handleRequestOpenProject();
  };

  const handleOpenSaveAsModal = (afterAction: 'new' | 'open' | 'exit' | null = null) => {
    const initial =
      jobDetails.jobName && jobDetails.jobName !== 'New Job'
        ? jobDetails.jobName
        : 'MaxCut_Job';

    if (isDesktopHost()) {
      void (async () => {
        const xml = exportProjectMc3Xml();
        const defaultName = `${initial.replace(/[\\/:*?"<>|\s]+/g, '_')}.mc3`;
        const res = await desktopSaveFileAs(defaultName, xml);
        if (res.ok && res.filePath) {
          const baseName = (res.fileName || initial).replace(/\.mc3$/i, '').replace(/\.xml$/i, '');
          markJobSaved(baseName, res.filePath);
          executePendingPostSaveAction(afterAction);
        } else if (afterAction === 'exit') {
          desktopConfirmCloseReady(false);
        }
      })();
      return;
    }

    setSaveAsName(initial);
    setPendingAfterSaveAs(afterAction);
    setSaveAsModalOpen(true);
    setTimeout(() => {
      saveAsInputRef.current?.focus();
      saveAsInputRef.current?.select();
    }, 20);
  };

  const handleSaveProject = (afterAction: 'new' | 'open' | 'exit' | null = null): boolean => {
    if (isDesktopHost()) {
      if (currentFilePath) {
        void (async () => {
          const xml = exportProjectMc3Xml();
          const res = await desktopSaveFile(currentFilePath, xml);
          if (res.ok) {
            markJobSaved(jobDetails.jobName || undefined, currentFilePath);
            executePendingPostSaveAction(afterAction);
          } else {
            alert(res.error || 'Failed to save file.');
            if (afterAction === 'exit') desktopConfirmCloseReady(false);
          }
        })();
        return true;
      }
      handleOpenSaveAsModal(afterAction);
      return false;
    }

    if (!jobDetails.jobName || jobDetails.jobName === 'New Job') {
      handleOpenSaveAsModal(afterAction);
      return false; // waiting on async Save As modal
    }
    downloadProjectFileWithName(jobDetails.jobName);
    executePendingPostSaveAction(afterAction);
    return true;
  };

  const handleBackupSettingsAndLibrary = () => {
    const backup = {
      backupFormat: 'MaxCutBusinessBackup',
      version: '2.9.6.8',
      exportedAt: new Date().toISOString(),
      materials,
      edgingMaterials,
      hardwareCatalog,
      labourCatalog,
      customers,
      libraryItems,
      settings: withoutOdooAddon(settings),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MaxCut_Backup_${new Date().toISOString().slice(0, 10)}.mcbackup.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (parsed.backupFormat !== 'MaxCutBusinessBackup') {
          alert('Selected file is not a valid MaxCut Settings & Library backup.');
          return;
        }
        if (Array.isArray(parsed.materials)) setMaterials(parsed.materials);
        if (Array.isArray(parsed.edgingMaterials)) setEdgingMaterials(parsed.edgingMaterials);
        if (Array.isArray(parsed.hardwareCatalog)) setHardwareCatalog(parsed.hardwareCatalog);
        if (Array.isArray(parsed.labourCatalog)) setLabourCatalog(parsed.labourCatalog);
        if (Array.isArray(parsed.customers)) setCustomers(parsed.customers);
        if (Array.isArray(parsed.libraryItems)) setLibraryItems(parsed.libraryItems);
        if (parsed.settings) setSettings((prev) => ({ ...prev, ...parsed.settings }));
        alert('Settings, materials, customers, and library restored successfully.');
      } catch {
        alert('Could not parse backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCombineJobFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await combineProjectData(String(reader.result || '').trim());
      if (res.canceled) return;
      if (!res.ok) {
        alert(res.error || 'Failed to combine MaxCut job.');
      } else {
        setActiveTab('input');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Save Changes confirmation modal state
  const [unsavedChangesModalOpen, setUnsavedChangesModalOpen] = useState(false);
  const [pendingUnsavedAction, setPendingUnsavedAction] = useState<
    'new' | 'open' | 'exit' | null
  >(null);

  const hasUnsavedContent =
    isDirty && (panels.length > 0 || edgingItems.length > 0 || hardware.length > 0 || labour.length > 0 || groups.length > 0);

  const handleRequestNewProject = () => {
    if (hasUnsavedContent) {
      setPendingUnsavedAction('new');
      setUnsavedChangesModalOpen(true);
    } else {
      clearNewProject();
    }
  };

  const handleRequestOpenProject = () => {
    if (hasUnsavedContent) {
      setPendingUnsavedAction('open');
      setUnsavedChangesModalOpen(true);
    } else if (isDesktopHost()) {
      void openProjectViaDesktopHost();
    } else {
      jsonFileInputRef.current?.click();
    }
  };

  const handleRequestExit = () => {
    if (hasUnsavedContent) {
      setPendingUnsavedAction('exit');
      setUnsavedChangesModalOpen(true);
    } else if (isDesktopHost()) {
      desktopConfirmCloseReady(true);
    } else {
      window.close();
    }
  };

  const handleConfirmSaveUnsaved = () => {
    setUnsavedChangesModalOpen(false);
    const action = pendingUnsavedAction;
    setPendingUnsavedAction(null);
    handleSaveProject(action);
  };

  const handleDiscardUnsaved = () => {
    setUnsavedChangesModalOpen(false);
    const action = pendingUnsavedAction;
    setPendingUnsavedAction(null);
    if (action === 'new') {
      clearNewProject();
    } else if (action === 'open') {
      if (isDesktopHost()) {
        void openProjectViaDesktopHost();
      } else {
        setTimeout(() => jsonFileInputRef.current?.click(), 120);
      }
    } else if (action === 'exit') {
      if (isDesktopHost()) {
        desktopConfirmCloseReady(true);
      } else {
        window.close();
      }
    }
  };

  const handleCancelUnsaved = () => {
    if (pendingUnsavedAction === 'exit' && isDesktopHost()) desktopConfirmCloseReady(false);
    setUnsavedChangesModalOpen(false);
    setPendingUnsavedAction(null);
  };

  const restartForDesktopUpdate = () => {
    setDesktopUpdateMode(null);
    if (isDirty) {
      setPendingUnsavedAction('exit');
      setUnsavedChangesModalOpen(true);
    } else {
      desktopConfirmCloseReady(true);
    }
  };

  // Load .mc3 file passed on the command line (Windows double-click / drag onto MaxCut.exe)
  useEffect(() => {
    if (!isDesktopHost()) return;
    let cancelled = false;
    void (async () => {
      const res = await desktopGetInitialFile();
      if (cancelled || !res.ok || !res.content) return;
      let text = res.content;
      if (res.isBase64) {
        try {
          const zip = await JSZip.loadAsync(res.content, { base64: true });
          const entry = Object.values(zip.files).find(
            (f) => !f.dir && /\.(mc3|mcx|xml|json)$/i.test(f.name)
          );
          if (entry) text = (await entry.async('string')).trim();
        } catch {
          return;
        }
      }
      const baseName = (res.fileName || 'MaxCut_Job').replace(/\.[^/.]+$/, '');
      const imported = await importProjectJson(text.trim(), baseName, res.filePath);
      if (imported.canceled) return;
      if (imported.ok) {
        markJobSaved(baseName, res.filePath ?? null);
        setActiveTab('input');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Native window message bridge to trigger save before host closes
  useEffect(() => {
    const handleTriggerSave = () => {
      handleSaveProject(null);
    };
    const handleTriggerSaveAndClose = () => {
      handleSaveProject('exit');
    };
    window.addEventListener('maxcut-trigger-save', handleTriggerSave);
    window.addEventListener('maxcut-trigger-save-and-close', handleTriggerSaveAndClose);
    return () => {
      window.removeEventListener('maxcut-trigger-save', handleTriggerSave);
      window.removeEventListener('maxcut-trigger-save-and-close', handleTriggerSaveAndClose);
    };
  }, [handleSaveProject]);

  // Browser beforeunload prompt if job has unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && panels.length > 0) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, panels.length]);

  // Prompt to re-optimize when settings or inputs change while a layout is open
  useEffect(() => {
    if (!isOptimizationStale) {
      reOptimizePromptDismissedRef.current = false;
      setReOptimizePromptOpen(false);
      return;
    }
    const settingsModalOpen =
      optimizationMethodModalOpen ||
      optimizationEngineModalOpen ||
      wastagePlacementModalOpen ||
      layoutGroupingModalOpen ||
      sawKerfModalOpen ||
      setupWizardModalOpen ||
      materialsDialogOpen ||
      Boolean(settingsMode);
    if (
      activeTab === 'layout' &&
      !settingsModalOpen &&
      !reOptimizePromptDismissedRef.current
    ) {
      setReOptimizePromptOpen(true);
    }
  }, [
    isOptimizationStale,
    activeTab,
    optimizationMethodModalOpen,
    optimizationEngineModalOpen,
    wastagePlacementModalOpen,
    layoutGroupingModalOpen,
    sawKerfModalOpen,
    setupWizardModalOpen,
    materialsDialogOpen,
    settingsMode,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const anyModalOpen =
        addPanelModalOpen ||
        addEdgingModalOpen ||
        addHardwareModalOpen ||
        addLabourModalOpen ||
        addGroupModalOpen ||
        materialsDialogOpen ||
        saveAsModalOpen ||
        massChangesModalOpen ||
        changeMaterialsModalOpen ||
        changePanelEdgingModalOpen ||
        changeQuantitiesModalOpen ||
        changePanelSizesModalOpen ||
        changePanelRotationModalOpen ||
        grainMatchGroupsModalOpen ||
        importInputItemsModalOpen ||
        importItemsCsvMappingModalOpen ||
        optimizationMethodModalOpen ||
        optimizationEngineModalOpen ||
        panelLabellingModalOpen ||
        wastagePlacementModalOpen ||
        layoutGroupingModalOpen ||
        sawKerfModalOpen ||
        fontSettingsModalOpen ||
        textSettingsModalOpen ||
        lineFillSettingsModalOpen ||
        setupWizardModalOpen ||
        currencyModalOpen ||
        panelDefaultsModalOpen ||
        exportInputItemsModalOpen ||
        exportLayoutsModalOpen ||
        sendToMachineModalOpen ||
        unsavedChangesModalOpen ||
        customerSelectorOpen ||
        Boolean(settingsMode) ||
        Boolean(reportPrintMode);
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!anyModalOpen && !isOptimizing && !isTextInput && activeTab === 'layout' &&
        !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const total = optimizationResult.sheets.length;
        if (total) {
          e.preventDefault();
          const index = Math.min(selectedSheetIndex, total - 1);
          const offset = e.key === 'ArrowLeft' ? -1 : 1;
          setSelectedSheetIndex(Math.max(0, Math.min(total - 1, index + offset)));
        }
        return;
      }

      if (!anyModalOpen && !isOptimizing && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey &&
        e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setReportPrintInitialTab('single');
        setReportPrintMode('reports');
        return;
      }

      // File shortcuts: Ctrl+N (New), Ctrl+S (Save), Ctrl+Alt+S (Save As...)
      if (e.ctrlKey && !e.shiftKey && e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleOpenSaveAsModal();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey) {
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          handleSaveProject();
          return;
        }
        if (e.key.toLowerCase() === 'o') {
          e.preventDefault();
          handleRequestOpenProject();
          return;
        }
        if (e.key.toLowerCase() === 'n' && !anyModalOpen) {
          e.preventDefault();
          handleRequestNewProject();
          return;
        }
      }

      // Universal Enter-to-next-field progression across all forms & modals
      if (
        e.key === 'Enter' &&
        !e.defaultPrevented &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        target &&
        target.tagName === 'INPUT'
      ) {
        const inputEl = target as HTMLInputElement;
        if (
          inputEl.type === 'text' ||
          inputEl.type === 'number' ||
          inputEl.type === 'email' ||
          inputEl.type === 'tel' ||
          inputEl.type === 'search'
        ) {
          const scope =
            inputEl.closest('[data-settings-content]') ||
            inputEl.closest('.fixed') ||
            inputEl.closest('main') ||
            document.body;
          const allInputs = Array.from(
            scope.querySelectorAll<HTMLInputElement>(
              'input[type="text"]:not([disabled]), input[type="number"]:not([disabled]), input[type="email"]:not([disabled]), input[type="tel"]:not([disabled])'
            )
          ).filter((el) => el.offsetParent !== null);
          const idx = allInputs.indexOf(inputEl);
          if (idx >= 0 && idx < allInputs.length - 1) {
            e.preventDefault();
            const nextInput = allInputs[idx + 1];
            nextInput.focus();
            nextInput.select();
            return;
          }
        }
      }

      // F5 -> Optimize
      if (e.key === 'F5' && !anyModalOpen) {
        e.preventDefault();
        reOptimize();
        return;
      }

      // Undo / Redo: Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z
      if (e.ctrlKey && !e.altKey && !anyModalOpen && !isTextInput) {
        if (!e.shiftKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          undo();
          return;
        }
        if (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) {
          e.preventDefault();
          redo();
          return;
        }
        if (!e.shiftKey && (e.key.toLowerCase() === 'i' || e.key === 'Insert')) {
          e.preventDefault();
          handleOpenAddPanel();
          return;
        }
        if (!e.shiftKey && e.key.toLowerCase() === 'm') {
          e.preventDefault();
          handleMultiplyDuplicateSelected();
          return;
        }
      }

      // Tab navigation shortcuts: Ctrl+1..4
      if (e.ctrlKey && !e.shiftKey && !e.altKey) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveTab('job_details');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setActiveTab('input');
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          setActiveTab('layout');
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setActiveTab('summary');
          return;
        }
        if (e.key.toLowerCase() === 'l') {
          if (activeTab === 'input') {
            e.preventDefault();
            libraryFilterInputRef.current?.focus();
            libraryFilterInputRef.current?.select();
          }
          return;
        }
        if (!anyModalOpen && !isTextInput) {
          if (e.key.toLowerCase() === 'd') {
            e.preventDefault();
            handleDuplicateSelectedPanel();
            return;
          }
          if (e.key.toLowerCase() === 'x') {
            e.preventDefault();
            handleCutSelectedPanel();
            return;
          }
          if (e.key.toLowerCase() === 'c') {
            e.preventDefault();
            handleCopySelectedPanel();
            return;
          }
          if (e.key.toLowerCase() === 'v') {
            e.preventDefault();
            handlePastePanel();
            return;
          }
          if (e.key.toLowerCase() === 'g' && selectedPanel) {
            e.preventDefault();
            handleMatchGrainOnSelected();
            return;
          }
        }
      }

      // Ctrl+Shift+G -> Manage Grain Match Groups
      if (
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'g' &&
        !anyModalOpen
      ) {
        e.preventDefault();
        handleManageGrainMatchGroups();
        return;
      }

      // Ctrl+Shift+M -> Mass Changes
      if (
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'm' &&
        !anyModalOpen
      ) {
        e.preventDefault();
        handleMassChangeMaterial();
        return;
      }

      // Arrange shortcuts: Ctrl+Num + (Group), Ctrl+Num - (Ungroup), Shift+Alt+Arrows (Move Out / Up / Down)
      if (!anyModalOpen && !isTextInput && activeTab === 'input') {
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'NumpadAdd') {
          e.preventDefault();
          handleGroupSelected();
          return;
        }
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'NumpadSubtract') {
          e.preventDefault();
          handleUngroupSelected();
          return;
        }
        if (!e.ctrlKey && e.shiftKey && e.altKey && e.key === 'ArrowLeft') {
          e.preventDefault();
          handleMoveOutSelected();
          return;
        }
        if (!e.ctrlKey && e.shiftKey && e.altKey && e.key === 'ArrowUp') {
          e.preventDefault();
          handleMoveSelected(-1);
          return;
        }
        if (!e.ctrlKey && e.shiftKey && e.altKey && e.key === 'ArrowDown') {
          e.preventDefault();
          handleMoveSelected(1);
          return;
        }
      }

      // Single-key & Add item shortcuts when no modal is open and user is not typing in an input (v2.9.5.7: Insert, Alt+Enter, Shift+Enter)
      if (!anyModalOpen && !isTextInput && !e.ctrlKey) {
        if (
          e.key === 'Insert' ||
          (e.key === 'Enter' && (e.altKey || e.shiftKey))
        ) {
          e.preventDefault();
          handleOpenAddPanel();
          return;
        }
        if (e.key === 'Enter' && !e.altKey && !e.shiftKey && hasAnySelection) {
          e.preventDefault();
          handleEditSelectedPanel();
          return;
        }
        if (e.key === 'Delete' && !e.altKey && !e.shiftKey && hasAnySelection) {
          e.preventDefault();
          handleDeleteSelectedPanel();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const extractProjectFileText = async (file: File): Promise<string> => {
    if (file.name.toLowerCase().endsWith('.mcpack') || file.name.toLowerCase().endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(file);
        const entry = Object.values(zip.files).find(
          (f) => !f.dir && /\.(mc3|mcx|xml|json)$/i.test(f.name)
        );
        if (entry) {
          return (await entry.async('string')).trim();
        }
      } catch {
        // Fallback to plain text if .mcpack isn't zip-compressed
      }
    }
    return (await file.text()).trim();
  };

  const handleOpenProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const baseName = file.name
      .replace(/\.mc3\.json$/i, '')
      .replace(/\.maxcut\.json$/i, '')
      .replace(/\.mcpack$/i, '')
      .replace(/\.mc3$/i, '')
      .replace(/\.json$/i, '')
      .replace(/\.xml$/i, '');
    try {
      const text = await extractProjectFileText(file);
      const res = await importProjectJson(text);
      if (res.canceled) return;
      if (!res.ok) {
        alert(res.error || 'Could not open MaxCut project file (.mc3).');
      } else {
        if (baseName) {
          markJobSaved(baseName);
        }
        setActiveTab('input');
      }
    } catch {
      alert('Failed to read the selected MaxCut project file.');
    }
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isMc3 =
      lowerName.endsWith('.mc3') ||
      lowerName.endsWith('.mcx') ||
      lowerName.endsWith('.mcpack');

    try {
      if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
        const csvText = await parseXlsxFileToCsv(file);
        if (!csvText.trim()) {
          alert('The selected Excel workbook appears to be empty.');
          return;
        }
        setImportCsvContent(csvText);
        setImportItemsCsvMappingModalOpen(true);
        return;
      }

      const text = isMc3 ? await extractProjectFileText(file) : (await file.text()).trim();

      // If a user selects a .mc3 file in the import dialog, open it as a project directly!
      if (
        isMc3 ||
        text.startsWith('<?xml') ||
        text.startsWith('<MaxCut') ||
        text.includes('<MaxCut') ||
        text.includes('<JobDetails>')
      ) {
        const baseName = file.name
          .replace(/\.mc3\.json$/i, '')
          .replace(/\.maxcut\.json$/i, '')
          .replace(/\.mcpack$/i, '')
          .replace(/\.mc3$/i, '')
          .replace(/\.json$/i, '')
          .replace(/\.xml$/i, '');
        const res = await importProjectJson(text);
      if (res.canceled) return;
        if (res.ok) {
          if (baseName) markJobSaved(baseName);
          setActiveTab('input');
        } else {
          alert(res.error || 'Could not open MaxCut project file (.mc3).');
        }
        return;
      }

      setImportCsvContent(text);
      setImportItemsCsvMappingModalOpen(true);
    } catch {
      alert('Failed to read the selected file.');
    }
  };

  const handleExportLayoutsOrMachine = async (
    format: 'png' | 'dxf' | MachineExportFormat,
    scope: 'all' | 'current',
    dxfOptions?: DxfExportOptions
  ) => {
    const sheetsToExport = (
      scope === 'current'
        ? [optimizationResult.sheets[selectedSheetIndex] ?? optimizationResult.sheets[0]]
        : optimizationResult.sheets
    ).filter((s): s is NonNullable<typeof s> => Boolean(s));

    if (sheetsToExport.length === 0) {
      alert('No optimized layouts available to export.');
      return;
    }

    const totalSheets = optimizationResult.sheets.length;
    const isPng = format === 'png';
    const ext = isPng ? 'png' : 'dxf';
    const resolvedDxfOpts: DxfExportOptions = {
      ...dxfOptions,
      preset:
        format === 'dxf_biesse'
          ? 'biesse'
          : dxfOptions?.preset || 'generic',
    };

    const outputFiles: { name: string; content: string | Blob }[] = [];

    for (let idx = 0; idx < sheetsToExport.length; idx++) {
      const sheet = sheetsToExport[idx];
      const sheetIdx = scope === 'current' ? selectedSheetIndex + 1 : idx + 1;
      const lenStr = formatDimension(sheet.sheetLength, unit, true);
      const widStr = formatDimension(sheet.sheetWidth, unit, true);
      const cleanMatName = (sheet.materialName || 'Sheet').replace(/[\\/:*?"<>|]/g, '_').trim();
      const fileName = `${cleanMatName} (${lenStr} x ${widStr}) - Layout ${sheetIdx} of ${totalSheets} (x${sheet.repeatCount}).${ext}`;

      if (isPng) {
        const blob = await renderSheetToPngBlob(sheet, unit, settings);
        outputFiles.push({ name: fileName, content: blob });
      } else {
        const dxfContent = generateSheetDxf(sheet, unit, resolvedDxfOpts);
        outputFiles.push({ name: fileName, content: dxfContent });
      }
    }

    if (outputFiles.length === 1) {
      const single = outputFiles[0];
      const blob =
        single.content instanceof Blob
          ? single.content
          : new Blob([single.content], { type: 'application/dxf;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = single.name;
      link.click();
      URL.revokeObjectURL(url);
    } else {
      const safeJob = (jobDetails.jobName || 'MaxCut_Job').replace(/[\\/:*?"<>|\s]+/g, '_');
      const suffix =
        format === 'dxf_biesse' ? 'Biesse_DXF' : isPng ? 'PNG' : 'DXF';
      await downloadFilesAsZip(outputFiles, `${safeJob}_${suffix}_Layouts.zip`);
    }
  };

  const handleTriggerImport = () => {
    try {
      const remembered = localStorage.getItem('maxcut_import_dont_ask_source');
      if (remembered) {
        csvFileInputRef.current?.click();
        return;
      }
    } catch {
      // ignore storage errors
    }
    setImportInputItemsModalOpen(true);
  };

  const handleExportCsv = () => {
    const headers = [
      'Name',
      `Length (${unit})`,
      `Width (${unit})`,
      'Quantity',
      'Material',
      'Grain',
      'Edging_L1',
      'Edging_L2',
      'Edging_W1',
      'Edging_W2',
    ];
    const rows = panels.map((p) => {
      const matName =
        materials.find((m) => m.id === p.materialId)?.name ?? p.materialId;
      const getEdgeName = (id?: string) =>
        id ? edgingMaterials.find((e) => e.id === id)?.name ?? '' : '';
      return [
        `"${p.name.replace(/"/g, '""')}"`,
        formatDimension(p.length, unit, false),
        formatDimension(p.width, unit, false),
        p.quantity,
        `"${matName.replace(/"/g, '""')}"`,
        p.grain,
        `"${getEdgeName(p.edging.length1)}"`,
        `"${getEdgeName(p.edging.length2)}"`,
        `"${getEdgeName(p.edging.width1)}"`,
        `"${getEdgeName(p.edging.width2)}"`,
      ].join(',');
    });
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(jobDetails.jobName || 'New_Job').replace(
      /\s+/g,
      '_'
    )}_export.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportResourceSummary = () => {
    const costing = computeJobCosting({
      panels,
      edgingItems,
      hardware,
      labour,
      groups,
      materials,
      edgingMaterials,
      jobDetails,
      settings,
      optimizationResult,
    });
    const headers = [
      'Category',
      'Resource Name',
      'Price per Unit',
      'Unit Description',
      'Units',
      'Line Cost',
      'Line Profit',
      'Line Price',
    ];
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows: string[][] = costing.lines.map((l) => [
      q(l.category),
      q(l.name),
      q(formatCurrency(l.unitPrice, settings)),
      q(l.unitDescription),
      q(l.unitsFormatted),
      q(formatCurrency(l.lineCost, settings)),
      q(formatCurrency(l.lineProfit, settings)),
      q(formatCurrency(l.linePrice, settings)),
    ]);
    rows.push(['""', '"Sub Total"', '""', '""', '""', q(formatCurrency(costing.totalCost, settings)), q(formatCurrency(costing.totalProfit, settings)), q(formatCurrency(costing.subtotalBeforeDiscount, settings))]);
    if (costing.discountPercent > 0) {
      rows.push(['""', q(`Customer Discount (${costing.discountPercent}%)`), '""', '""', '""', '""', '""', q(`-${formatCurrency(costing.discountAmount, settings)}`)]);
    }
    if (costing.tax1Percent > 0) {
      rows.push(['""', q(`${costing.tax1Name} (${costing.tax1Percent}%)`), '""', '""', '""', '""', '""', q(formatCurrency(costing.tax1Amount, settings))]);
    }
    if (costing.tax2Percent > 0) {
      rows.push(['""', q(`${costing.tax2Name} (${costing.tax2Percent}%)`), '""', '""', '""', '""', '""', q(formatCurrency(costing.tax2Amount, settings))]);
    }
    rows.push(['""', '"Grand Total"', '""', '""', '""', q(formatCurrency(costing.totalCost, settings)), q(formatCurrency(costing.totalProfit, settings)), q(formatCurrency(costing.grandTotal, settings))]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(jobDetails.jobName || 'New_Job').replace(/\s+/g, '_')}_resource_summary.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Drag & drop file support (matches MaxCut v2.9.4.4 feature: .mc3/.mcpack project or .csv/.xlsx import)
  const handleFileDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    const nameLower = file.name.toLowerCase();

    try {
      if (
        nameLower.endsWith('.mc3') ||
        nameLower.endsWith('.mcx') ||
        nameLower.endsWith('.mcpack') ||
        nameLower.endsWith('.json')
      ) {
        const text = await extractProjectFileText(file);
        const baseName = file.name.replace(/\.[^/.]+$/, '');
        const res = await importProjectJson(text);
      if (res.canceled) return;
        if (res.ok) {
          if (baseName) markJobSaved(baseName);
          setActiveTab('input');
        } else {
          alert(res.error || 'Could not open MaxCut project file.');
        }
      } else if (nameLower.endsWith('.xlsx') || nameLower.endsWith('.xls')) {
        const csvText = await parseXlsxFileToCsv(file);
        if (csvText.trim()) {
          setImportCsvContent(csvText);
          setImportItemsCsvMappingModalOpen(true);
        }
      } else if (nameLower.endsWith('.csv') || nameLower.endsWith('.txt') || nameLower.endsWith('.tsv')) {
        const text = (await file.text()).trim();
        setImportCsvContent(text);
        setImportItemsCsvMappingModalOpen(true);
      }
    } catch {
      alert('Could not read dropped file.');
    }
  };

  const excludedCount =
    panels.filter((p) => !p.enabled).reduce((s, p) => s + (p.quantity || 1), 0) +
    edgingItems.filter((e) => e.enabled === false).reduce((s, e) => s + (e.quantity || 1), 0) +
    hardware.filter((h) => h.enabled === false).reduce((s, h) => s + (h.quantity || 1), 0) +
    labour.filter((l) => l.enabled === false).reduce((s, l) => s + (l.quantity || 1), 0) +
    groups.filter((g) => !g.enabled).length;
  const totalJobItems =
    panels.filter((p) => p.enabled).reduce((s, p) => s + (p.quantity || 1), 0) +
    edgingItems.filter((e) => e.enabled !== false).reduce((s, e) => s + (e.quantity || 1), 0) +
    hardware.filter((h) => h.enabled !== false).reduce((s, h) => s + (h.quantity || 1), 0) +
    labour.filter((l) => l.enabled !== false).reduce((s, l) => s + (l.quantity || 1), 0);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={handleFileDrop}
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#f0f0f0] text-[#111] font-sans select-none"
    >
      {/* Hidden File Inputs */}
      <input
        ref={csvFileInputRef}
        type="file"
        accept=".csv,.txt,.tsv,.xlsx,.xls"
        onChange={handleImportCsvFile}
        className="hidden"
      />
      <input
        ref={jsonFileInputRef}
        type="file"
        accept=".mc3,.mcx,.mcpack,.json"
        onChange={handleOpenProjectFile}
        className="hidden"
      />
      <input
        ref={combineFileInputRef}
        type="file"
        accept=".mc3,.mcx,.json"
        onChange={handleCombineJobFile}
        className="hidden"
      />
      <input
        ref={restoreBackupInputRef}
        type="file"
        accept=".json,.mcbackup.json"
        onChange={handleRestoreBackupFile}
        className="hidden"
      />

      {/* Top Menu Bar, Folder Tabs & Context-Sensitive Metallic Ribbon Toolbar */}
      <TopToolbar
        onOpenMaterialsDialog={handleOpenMaterialsDialog}
        onOpenMaxCutSettings={handleOpenMaxCutSettings}
        onOpenReportPrintModal={(mode, initialTab = 'single') => {
          setReportPrintInitialTab(initialTab);
          setReportPrintMode(mode);
        }}
        activeReportPrintMode={reportPrintMode}
        onOpenAddPanel={handleOpenAddPanel}
        onOpenAddEdging={() => {
          setEditingEdgingItem(null);
          setAddEdgingModalOpen(true);
        }}
        onOpenAddHardware={() => {
          setEditingHardwareItem(null);
          setAddHardwareModalOpen(true);
        }}
        onOpenAddLabour={() => {
          setEditingLabourItem(null);
          setAddLabourModalOpen(true);
        }}
        onOpenAddGroup={() => setAddGroupModalOpen(true)}
        onEditSelectedPanel={handleEditSelectedPanel}
        onDeleteSelectedPanel={handleDeleteSelectedPanel}
        onDuplicateSelectedPanel={() => handleDuplicateSelectedPanel(1)}
        onMultiplyDuplicateSelected={handleMultiplyDuplicateSelected}
        onToggleExcludeSelected={handleToggleExcludeSelected}
        onMoveSelectedUp={() => handleMoveSelected(-1)}
        onMoveSelectedDown={() => handleMoveSelected(1)}
        onGroupSelected={handleGroupSelected}
        onUngroupSelected={handleUngroupSelected}
        onMoveOutSelected={handleMoveOutSelected}
        canGroupSelected={canGroupSelected}
        canUngroupSelected={canUngroupSelected}
        canMoveOutSelected={canMoveOutSelected}
        canMoveSelectedUp={canMoveSelectedUp}
        canMoveSelectedDown={canMoveSelectedDown}
        onCutSelectedPanel={handleCutSelectedPanel}
        onCopySelectedPanel={handleCopySelectedPanel}
        onPastePanel={handlePastePanel}
        onImportCsvClick={handleTriggerImport}
        onOpenImportInputItemsModal={() => setImportInputItemsModalOpen(true)}
        onCombineJobClick={() => combineFileInputRef.current?.click()}
        onBackupSettingsClick={handleBackupSettingsAndLibrary}
        onRestoreBackupClick={() => restoreBackupInputRef.current?.click()}
        onImportOriginalMaxCut={isDesktopHost() ? () => setOriginalMaxCutImportOpen(true) : undefined}
        onFocusLibraryClick={() => {
          setTimeout(() => {
            libraryFilterInputRef.current?.focus();
            libraryFilterInputRef.current?.select();
          }, 30);
        }}
        onExportCsvClick={handleExportCsv}
        onExportResourceSummaryClick={handleExportResourceSummary}
        onOpenExportInputItemsModal={() => setExportInputItemsModalOpen(true)}
        onOpenExportLayoutsModal={() => setExportLayoutsModalOpen(true)}
        onOpenSendToMachineModal={() => setSendToMachineModalOpen(true)}
        onRequestNewProject={handleRequestNewProject}
        onRequestExit={handleRequestExit}
        onCheckForUpdates={() => {
          setAutoGithubUpdate(null);
          setDesktopUpdateMode('check');
        }}
        onAbout={() => setDesktopUpdateMode('about')}
        onOpenProjectClick={handleRequestOpenProject}
        onOpenRecentFile={handleOpenRecentFile}
        onSaveProjectClick={() => handleSaveProject(null)}
        onSaveAsProjectClick={() => handleOpenSaveAsModal(null)}
        onMassChangeMaterial={handleMassChangeMaterial}
        onMatchGrainClick={handleMatchGrainOnSelected}
        onEditGrainMatchGroup={handleEditGrainMatchGroup}
        onManageGrainMatchGroups={handleManageGrainMatchGroups}
        hasGrainMatchGroup={Boolean(selectedPanel?.grainMatchGroup)}
        hasSelectedPanel={hasAnySelection}
        selectedSheetIndex={selectedSheetIndex}
        onSelectSheetIndex={setSelectedSheetIndex}
        showShortcuts={showShortcuts}
        onToggleShortcuts={() => setShowShortcuts((v) => !v)}
        onOpenCustomerSelector={() => setCustomerSelectorOpen(true)}
        onOpenOdooAddonModal={() => setOdooAddonModalOpen(true)}
        onOpenSendToOdooModal={() => setSendToOdooModalOpen(true)}
      />

      {/* Main Tab Content */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
        {activeTab === 'job_details' && (
          <JobDetailsTab
            onOpenCustomerSelector={() => setCustomerSelectorOpen(true)}
            onOpenSendToOdoo={() => setSendToOdooModalOpen(true)}
          />
        )}
        {activeTab === 'input' && (
          <InputItemsTab
            selectedPanelId={selectedPanelId}
            onSelectPanelId={setSelectedPanelId}
            onOpenAddPanelModal={handleOpenAddPanel}
            onOpenEditPanelModal={(panel) => {
              setEditingPanel(panel);
              setAddPanelModalOpen(true);
            }}
            onOpenAddEdgingModal={() => {
              setEditingEdgingItem(null);
              setAddEdgingModalOpen(true);
            }}
            onOpenEditEdgingModal={(item) => {
              setEditingEdgingItem(item);
              setAddEdgingModalOpen(true);
            }}
            onOpenAddHardwareModal={() => {
              setEditingHardwareItem(null);
              setAddHardwareModalOpen(true);
            }}
            onOpenEditHardwareModal={(item) => {
              setEditingHardwareItem(item);
              setAddHardwareModalOpen(true);
            }}
            onOpenAddLabourModal={() => {
              setEditingLabourItem(null);
              setAddLabourModalOpen(true);
            }}
            onOpenEditLabourModal={(item) => {
              setEditingLabourItem(item);
              setAddLabourModalOpen(true);
            }}
            onOpenAddGroupModal={(grp) => {
              setEditingGroupItem(grp ?? null);
              setAddGroupModalOpen(true);
            }}
            onImportCsvClick={handleTriggerImport}
            onOpenProjectClick={() => jsonFileInputRef.current?.click()}
            showShortcuts={showShortcuts}
            libraryFilterInputRef={libraryFilterInputRef}
            onOpenMassChanges={(section) => {
              setMassChangesInitialSection(section ?? null);
              setMassChangesModalOpen(true);
            }}
            onMatchGrainClick={handleMatchGrainOnSelected}
            onEditGrainMatchGroup={handleEditGrainMatchGroup}
            onManageGrainMatchGroups={handleManageGrainMatchGroups}
            onGroupSelected={handleGroupSelected}
            onUngroupSelected={handleUngroupSelected}
            onMoveOutSelected={handleMoveOutSelected}
            onMoveSelectedUp={() => handleMoveSelected(-1)}
            onMoveSelectedDown={() => handleMoveSelected(1)}
            canGroupSelected={canGroupSelected}
            canUngroupSelected={canUngroupSelected}
            canMoveOutSelected={canMoveOutSelected}
            canMoveSelectedUp={canMoveSelectedUp}
            canMoveSelectedDown={canMoveSelectedDown}
            onDuplicateSelectedPanel={() => handleDuplicateSelectedPanel(1)}
            onMultiplyDuplicateSelected={handleMultiplyDuplicateSelected}
            onCutSelectedPanel={handleCutSelectedPanel}
            onCopySelectedPanel={handleCopySelectedPanel}
            onPastePanel={handlePastePanel}
            onViewOccurrencesOnLayouts={(panelId) => {
              const idx = optimizationResult.sheets.findIndex((s) =>
                s.parts.some((pt) => pt.panelId === panelId)
              );
              if (idx >= 0) setSelectedSheetIndex(idx);
              setActiveTab('layout');
            }}
          />
        )}
        {activeTab === 'layout' && (
          <SheetLayoutTab
            selectedSheetIndex={selectedSheetIndex}
            onSelectSheetIndex={setSelectedSheetIndex}
            zoom={zoom}
            onZoomChange={setZoom}
            showShortcuts={showShortcuts}
            rotateLayout={rotateLayout}
            flipLayout={flipLayout}
            onOpenMaxCutSettings={handleOpenMaxCutSettings}
            onGoToPanelInputItem={(panelId) => {
              setSelectedPanelId(panelId);
              setActiveTab('input');
            }}
            onEditPanel={(panel) => {
              setEditingPanel(panel);
              setAddPanelModalOpen(true);
            }}
            onEditSheetMaterial={materialId => handleOpenMaterialsDialog('sheets', materialId)}
            onExportLayouts={() => setExportLayoutsModalOpen(true)}
            onOpenAddPanel={handleOpenAddPanel}
          />
        )}
        {activeTab === 'summary' && (isOptimizing
          ? <div className="flex-1" aria-busy="true" />
          : <SummaryTab onOpenAddPanel={handleOpenAddPanel} />)}
      </main>
      {isOptimizing && <OptimizationProcessing />}

      {/* Bottom Status Bar (Pixel-sampled #A9A9A9 silver bar matching MaxCut 2.9.6.8!) */}
      {(activeTab === 'input' || activeTab === 'layout' || activeTab === 'summary') && (
        <footer
          className={`no-print flex items-center justify-between px-1.5 h-[24px] text-[12px] select-none ${
            (activeTab === 'layout' && optimizationResult.sheets.length === 0) ||
            (activeTab === 'summary' && totalJobItems === 0)
              ? 'border-t border-[#d0d0d0] bg-[#f0f0f0] text-[#bfbfbf]'
              : 'mc-status-bar text-[#000]'
          }`}
        >
          {activeTab === 'layout' ? (
            <div className="flex items-center gap-2">
              {[
                { label: 'Export', action: () => setExportLayoutsModalOpen(true) },
                { label: 'Zoom In', action: () => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2))) },
                { label: 'Zoom Out', action: () => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2))) },
                { label: 'Scale to Fit', action: () => setZoom(1) },
                { label: 'Rotate Layout', action: () => setRotateLayout((r) => !r) },
                { label: 'Flip', action: () => setFlipLayout((f) => !f) },
              ].map(({ label, action }) => {
                const disabled = optimizationResult.sheets.length === 0;
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={disabled}
                    onClick={action}
                    className={
                      disabled
                        ? 'text-[#bfbfbf] text-[11px] font-normal cursor-default pointer-events-none px-2'
                        : 'mc-status-btn px-3 h-[20px] text-[11px] text-[#000] cursor-pointer'
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : activeTab === 'summary' ? (
            <div>
              <button
                type="button"
                disabled={totalJobItems === 0}
                onClick={handleExportResourceSummary}
                className={
                  totalJobItems === 0
                    ? 'text-[#bfbfbf] text-[11px] font-normal cursor-default pointer-events-none px-2'
                    : 'mc-status-btn px-3 h-[20px] text-[11px] text-[#000] cursor-pointer'
                }
              >
                Export Summary
              </button>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => {
                  if (panels.length > 0) handleExportCsv();
                  else setExportInputItemsModalOpen(true);
                }}
                className="mc-status-btn px-3 h-[20px] text-[12px] text-[#000] cursor-pointer leading-none"
              >
                Export
              </button>
            </div>
          )}

          {activeTab === 'input' && (
            <div className="flex items-center gap-4 pr-2 text-[12px] text-[#000]">
              <span>Excluded Items : {excludedCount}</span>
              <span>Job Items : {totalJobItems}</span>
            </div>
          )}
        </footer>
      )}

      {/* Add / Edit Panel Modal */}
      <AddPanelModal
        isOpen={addPanelModalOpen}
        onClose={() => setAddPanelModalOpen(false)}
        editingPanel={editingPanel}
        onOpenMaterialsManager={(tab) => handleOpenMaterialsDialog(tab)}
      />

      {/* Add / Edit Edging Modal (Matches Screenshot 1 & 3) */}
      <AddEdgingModal
        isOpen={addEdgingModalOpen}
        onClose={() => setAddEdgingModalOpen(false)}
        onOpenMaterialsManager={(tab) => handleOpenMaterialsDialog(tab)}
        editingItem={editingEdgingItem}
      />

      {/* Add / Edit Hardware Modal */}
      <AddHardwareModal
        isOpen={addHardwareModalOpen}
        onClose={() => setAddHardwareModalOpen(false)}
        editingItem={editingHardwareItem}
      />

      {/* Add / Edit Labour Modal */}
      <AddLabourModal
        isOpen={addLabourModalOpen}
        onClose={() => setAddLabourModalOpen(false)}
        editingItem={editingLabourItem}
      />

      {/* Add / Edit Group Modal */}
      <AddGroupModal
        isOpen={addGroupModalOpen}
        onClose={() => {
          setAddGroupModalOpen(false);
          setEditingGroupItem(null);
        }}
        editingGroup={editingGroupItem}
        selectedPanelIds={selectedIds.length > 0 ? selectedIds : selectedPanel ? [selectedPanel.id] : []}
      />

      {/* MaxCut Settings Dialogs */}
      <MaxCutSettingsDialog
        mode={settingsMode}
        initialSubTab={settingsSubTab}
        onClose={() => setSettingsMode(null)}
      />

      {/* Materials & Edging Manager Modal */}
      <MaterialsDialog
        isOpen={materialsDialogOpen}
        onClose={() => setMaterialsDialogOpen(false)}
        initialSection={dialogSection}
        initialSheetMaterialId={sheetMaterialToEdit}
      />
      {originalMaxCutImportOpen && (
        <OriginalMaxCutImportModal onClose={() => setOriginalMaxCutImportOpen(false)} onImport={(data, includeSettings) => {
          setMaterials(items => mergeMaterialLibrary(items, data.materials));
          setEdgingMaterials(items => mergeMaterialLibrary(items, data.edgingMaterials));
          setHardwareCatalog(items => mergeMaterialLibrary(items, data.hardware));
          setLabourCatalog(items => mergeMaterialLibrary(items, data.labour));
          setCustomers(items => mergeMaterialLibrary(items, data.customers));
          setLibraryItems(items => mergeMaterialLibrary(items, data.library));
          if (includeSettings && data.hasSettings) {
            setSettings(data.applySettings);
            if (data.unit) setUnit(data.unit);
          }
          setOriginalMaxCutImportOpen(false);
          setActiveTab('input');
        }} />
      )}

      {/* Select a Report to Print Modal (Labels & Reports) */}
      <ReportPrintModal
        mode={isOptimizing ? null : reportPrintMode}
        initialTab={reportPrintInitialTab}
        selectedSheetIndex={selectedSheetIndex}
        onClose={() => setReportPrintMode(null)}
        onOpenPrintSettings={() => {
          setReportPrintMode(null);
          handleOpenMaxCutSettings('print');
        }}
      />

      {/* MaxCut Save As Dialog (for naming & saving the job e.g. "244") */}
      {saveAsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 select-none font-sans text-[12px] text-[#111]">
          <div className="w-[clamp(440px,32vw,580px)] max-w-[94vw] max-h-[90vh] border border-[#1883d7] bg-[#f0f0f0] shadow-2xl">
            {/* Title Bar */}
            <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d9d9d9]">
              <div className="flex items-center gap-2">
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
                <span>Save As</span>
              </div>
              <button
                type="button"
                onClick={() => setSaveAsModalOpen(false)}
                className="px-2 py-0.5 text-[#555] hover:bg-[#e81123] hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right">File name:</label>
                <div className="col-span-9">
                  <input
                    ref={saveAsInputRef}
                    type="text"
                    value={saveAsName}
                    onChange={(e) => setSaveAsName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        downloadProjectFileWithName(saveAsName);
                        setSaveAsModalOpen(false);
                        const act = pendingAfterSaveAs;
                        setPendingAfterSaveAs(null);
                        executePendingPostSaveAction(act);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setSaveAsModalOpen(false);
                        setPendingAfterSaveAs(null);
                      }
                    }}
                    className="w-full border border-[#0078d7] bg-white px-2 py-1 text-[12px] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right">Save as type:</label>
                <div className="col-span-9">
                  <select
                    className="w-full border border-[#8e8f8f] bg-white px-2 py-1 text-[12px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  >
                    <option value="mc3">MaxCut Files (*.mc3)</option>
                    <option value="all">All Files (*.*)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadProjectFileWithName(saveAsName);
                    setSaveAsModalOpen(false);
                    const act = pendingAfterSaveAs;
                    setPendingAfterSaveAs(null);
                    executePendingPostSaveAction(act);
                  }}
                  className="w-[88px] py-1 border-2 border-[#0078d7] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaveAsModalOpen(false);
                    setPendingAfterSaveAs(null);
                  }}
                  className="w-[88px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MaxCut Mass Changes Dialog (Matches Screenshot!) */}
      <MassChangesModal
        isOpen={massChangesModalOpen}
        onClose={() => {
          setMassChangesModalOpen(false);
          setMassChangesInitialSection(null);
        }}
        initialSection={massChangesInitialSection}
        panels={panels}
        setPanels={setPanels}
        materials={materials}
        edgingMaterials={edgingMaterials}
        unit={unit}
        onChangeMaterialsClick={() => setChangeMaterialsModalOpen(true)}
        onChangePanelEdgingClick={() => setChangePanelEdgingModalOpen(true)}
        onChangeQuantitiesClick={() => setChangeQuantitiesModalOpen(true)}
        onChangePanelSizesClick={() => setChangePanelSizesModalOpen(true)}
        onChangePanelRotationClick={() => setChangePanelRotationModalOpen(true)}
      />

      {/* MaxCut Change Materials Dialog (Matches Screenshot!) */}
      <ChangeMaterialsModal
        isOpen={changeMaterialsModalOpen}
        onClose={() => setChangeMaterialsModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        materials={materials}
        edgingMaterials={edgingMaterials}
        selectedPanelId={selectedPanelId}
      />

      {/* MaxCut Change Panel Edging Dialog (Matches Screenshot!) */}
      <ChangePanelEdgingModal
        isOpen={changePanelEdgingModalOpen}
        onClose={() => setChangePanelEdgingModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        edgingMaterials={edgingMaterials}
        selectedPanelId={selectedPanelId}
      />

      {/* MaxCut Change Quantities Dialog (Matches Screenshot!) */}
      <ChangeQuantitiesModal
        isOpen={changeQuantitiesModalOpen}
        onClose={() => setChangeQuantitiesModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        selectedPanelId={selectedPanelId}
      />

      {/* MaxCut Change Panel Sizes Dialog (Matches Screenshot!) */}
      <ChangePanelSizesModal
        isOpen={changePanelSizesModalOpen}
        onClose={() => setChangePanelSizesModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        unit={unit}
        selectedPanelId={selectedPanelId}
      />

      {/* MaxCut Change Panel Rotation Dialog (Matches Screenshot!) */}
      <ChangePanelRotationModal
        isOpen={changePanelRotationModalOpen}
        onClose={() => setChangePanelRotationModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        materials={materials}
        selectedPanelId={selectedPanelId}
      />

      {/* MaxCut Grain Match Groups Dialog */}
      <GrainMatchGroupsModal
        isOpen={grainMatchGroupsModalOpen}
        onClose={() => setGrainMatchGroupsModalOpen(false)}
        panels={panels}
        setPanels={setPanels}
        selectedPanelId={selectedPanelId}
        editingGroupName={editingGrainGroupName}
      />

      {/* Import Input Items Modal (Cab Master, CSV, Excel, KD Max, SketchUp - Screenshot media_1792968424588_5e746412.png) */}
      <ImportInputItemsModal
        isOpen={importInputItemsModalOpen}
        onClose={() => setImportInputItemsModalOpen(false)}
        onSelectImportSource={() => {
          csvFileInputRef.current?.click();
        }}
      />

      {/* Import CSV with Column Mapping & Live Preview (Screenshot media_1792970312835_aa8a3cc6.png) */}
      <ImportItemsCsvMappingModal
        isOpen={importItemsCsvMappingModalOpen}
        onClose={() => setImportItemsCsvMappingModalOpen(false)}
        rawCsvContent={importCsvContent}
        onFileLoaded={(content) => setImportCsvContent(content)}
        onConfirmImportAsProject={async (xmlContent) => {
          const res = await importProjectJson(xmlContent);
      if (res.canceled) return;
          if (res.ok) {
            setActiveTab('input');
          }
        }}
        onConfirmImport={async (newPanels, materialReferences) => {
          const ok = await importInputItems({panels:newPanels, materialReferences});
          if (ok && newPanels.length) {
            setSelectedPanelId(newPanels[0].id);
            setActiveTab('input');
          }
          return ok;
        }}
      />

      {/* MaxCut Optimization Method Modal (Screenshot media_1792976128775_9e03d8bc.png) */}
      <OptimizationMethodModal
        isOpen={optimizationMethodModalOpen}
        onClose={() => setOptimizationMethodModalOpen(false)}
      />

      {/* MaxCut Optimization Engine Modal (Screenshot media_1792976206279_32510b8c.png) */}
      <OptimizationEngineModal
        isOpen={optimizationEngineModalOpen}
        onClose={() => setOptimizationEngineModalOpen(false)}
      />

      {/* MaxCut Panel Optimization Labelling Modal (Screenshot media_1792976508503_b428a3d0.png) */}
      <PanelOptimizationLabellingModal
        isOpen={panelLabellingModalOpen}
        onClose={() => setPanelLabellingModalOpen(false)}
      />

      {/* MaxCut Wastage Placement Modal (Screenshots media_1792976576791_f4bcd71b.png & media_1792976601175_6c2f1d03.png) */}
      <WastagePlacementModal
        isOpen={wastagePlacementModalOpen}
        onClose={() => setWastagePlacementModalOpen(false)}
      />

      {/* MaxCut Layout Grouping Modal (Screenshot media_1792976679529_73959d61.png) */}
      <LayoutGroupingModal
        isOpen={layoutGroupingModalOpen}
        onClose={() => setLayoutGroupingModalOpen(false)}
      />

      {/* MaxCut Saw Kerf Modal (Screenshot media_1792976845595_19faaf67.png) */}
      <SawKerfModal
        isOpen={sawKerfModalOpen}
        onClose={() => setSawKerfModalOpen(false)}
      />

      {/* MaxCut Font Settings Modal (Screenshot media_1792977013926_d89aee44.png) */}
      <FontSettingsModal
        isOpen={fontSettingsModalOpen}
        onClose={() => setFontSettingsModalOpen(false)}
      />

      {/* MaxCut Text Settings Modal (Screenshot media_1792977066943_c8defd91.png) */}
      <TextSettingsModal
        isOpen={textSettingsModalOpen}
        onClose={() => setTextSettingsModalOpen(false)}
      />

      {/* MaxCut Line / Fill Settings Modal (Screenshot media_1792977126677_24fe5401.png) */}
      <LineFillSettingsModal
        isOpen={lineFillSettingsModalOpen}
        onClose={() => setLineFillSettingsModalOpen(false)}
      />

      {/* MaxCut Launch Setup Wizard (Screenshots media_1792979228428_5d178085.png to media_1792979417952_1720507c.png) */}
      <SetupWizardModal
        isOpen={setupWizardModalOpen}
        onClose={() => setSetupWizardModalOpen(false)}
        onReOptimize={() => {
          reOptimize();
        }}
      />

      {/* Re-Optimization Required Overlay (Matches Real MaxCut Optimized Sheets overlay) */}
      {reOptimizePromptOpen && activeTab === 'layout' && (
        <div className="fixed inset-0 top-[112px] z-[45] flex items-center justify-center bg-white/60 select-none font-sans">
          <div className="w-[clamp(440px,32vw,580px)] max-w-[94vw] max-h-[90vh] border border-[#000] bg-[#efefef] shadow-lg overflow-hidden flex flex-col">
            <div className="bg-[#cccccc] px-2.5 py-1 border-b border-[#555] text-[12px] text-[#000]">
              Re-Optimization Required
            </div>
            <div className="px-5 pt-4 pb-5 text-[13px] text-[#111] leading-snug">
              Changes have been made that will effect the optimization layout. Click the button below to re-optimize.
            </div>
            <div className="pb-6 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  reOptimize();
                  reOptimizePromptDismissedRef.current = false;
                  setReOptimizePromptOpen(false);
                }}
                className="w-[235px] h-[82px] border border-[#e0a800] hover:border-[#c98b00] bg-[linear-gradient(180deg,#ffffff_0%,#f0f0f0_48%,#bdbdbd_50%,#b2b2b2_100%)] hover:brightness-105 flex flex-col items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <img src="/icons/maxcut/optimize.png" alt="" className="w-6 h-6 object-contain" />
                <span className="text-[13px] font-semibold text-[#000]">Re-Optimize</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MaxCut Currency Settings Modal (Screenshot media_1793047901559_7b52f421.png) */}
      <CurrencySettingsModal
        isOpen={currencyModalOpen}
        onClose={() => setCurrencyModalOpen(false)}
      />

      {/* MaxCut Panel Defaults Modal (Screenshot media_1793046864900_8b24f8ce.png) */}
      <PanelDefaultsModal
        isOpen={panelDefaultsModalOpen}
        onClose={() => setPanelDefaultsModalOpen(false)}
      />

      {/* MaxCut Export Input Items Modal (Screenshot media_1793052889796_85a56b43.png) */}
      <ExportInputItemsModal
        isOpen={exportInputItemsModalOpen}
        onClose={() => setExportInputItemsModalOpen(false)}
        onExport={(format) => {
          if (format === 'excel') {
            exportInputItemsToXlsx(
              panels,
              materials,
              edgingMaterials,
              unit,
              jobDetails.jobName || 'MaxCut_Job'
            );
          } else {
            handleExportCsv();
          }
        }}
      />

      {/* MaxCut Export Layouts Modal (Screenshots media_1793052920316_4e341201.png & media_1793053649877_6b893e4b.png) */}
      <ExportLayoutsModal
        isOpen={exportLayoutsModalOpen}
        onClose={() => setExportLayoutsModalOpen(false)}
        onExport={(format, scope, dxfOptions) => {
          void handleExportLayoutsOrMachine(format, scope, dxfOptions);
        }}
      />

      {/* MaxCut Send to Machine Modal (Screenshot media_1793053017608_6f7d603b.png) */}
      <SendToMachineModal
        isOpen={sendToMachineModalOpen}
        onClose={() => setSendToMachineModalOpen(false)}
        onExport={(format, scope, dxfOptions) => {
          void handleExportLayoutsOrMachine(format, scope, dxfOptions);
        }}
      />

      {/* Save Changes confirmation dialog when closing/clearing unsaved job (Screenshot media_1793055646814_764e996a.png) */}
      <SaveUnsavedChangesModal
        isOpen={unsavedChangesModalOpen}
        onYes={handleConfirmSaveUnsaved}
        onNo={handleDiscardUnsaved}
        onCancel={handleCancelUnsaved}
      />

      {/* Customer Selector Modal */}
      <CustomerSelectorModal
        isOpen={customerSelectorOpen}
        onClose={() => setCustomerSelectorOpen(false)}
        onSelectCustomer={handleSelectCustomer}
        customers={customers}
        onAddCustomer={addCustomer}
        onUpdateCustomer={updateCustomer}
        onDeleteCustomer={deleteCustomer}
      />

      {desktopUpdateMode && <DesktopUpdatesModal
        mode={desktopUpdateMode}
        initialGithubUpdate={autoGithubUpdate}
        onClose={() => {
          setDesktopUpdateMode(null);
          setAutoGithubUpdate(null);
        }}
        onRestart={restartForDesktopUpdate}
      />}

      {/* Optional Addon Manager & Odoo Online v20 Integration Modal */}
      <OdooAddonModal
        isOpen={odooAddonModalOpen}
        onClose={() => setOdooAddonModalOpen(false)}
      />

      {/* Send Job Summary to Odoo Modal (Triggered from Optimized Sheets far-right) */}
      <SendToOdooModal
        isOpen={sendToOdooModalOpen}
        onClose={() => setSendToOdooModalOpen(false)}
        onOpenOdooSettings={() => {
          setSendToOdooModalOpen(false);
          setOdooAddonModalOpen(true);
        }}
        onAutoSaveNamedJob={(name) => {
          setPendingOdooSaveName(name);
        }}
      />

      {/* Confirm Grain Direction for any Odoo-imported board used in the open job */}
      {(() => {
        const usedIds = new Set(panels.filter((p) => p.enabled).map((p) => p.materialId));
        const unconfirmed = materials.filter((m) => usedIds.has(m.id) && m.needsGrainConfirmation);
        if (!unconfirmed.length) return null;
        return (
          <BoardGrainConfirmModal
            boards={unconfirmed}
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
        );
      })()}
    </div>
  );
};

export function App() {
  return (
    <ProjectProvider>
      <MainWorkspace />
    </ProjectProvider>
  );
}

export default App;
