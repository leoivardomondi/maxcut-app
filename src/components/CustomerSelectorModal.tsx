import React, { useState, useMemo } from 'react';
import { X } from 'lucide-react';
import { CustomerRecord } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';
import { MaxCutMessageBox } from './MaxCutMessageBox';

type SortColumn = 'name' | 'email' | 'phone' | 'cell';
type SortDirection = 'asc' | 'desc';

interface CustomerSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer: (customer: CustomerRecord) => void;
  customers: CustomerRecord[];
  onAddCustomer?: (customer: CustomerRecord) => void;
  onUpdateCustomer?: (customer: CustomerRecord) => void;
  onDeleteCustomer?: (id: string) => void;
}

export const CustomerSelectorModal: React.FC<CustomerSelectorModalProps> = ({
  isOpen,
  onClose,
  onSelectCustomer,
  customers,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
}) => {
  const [filterText, setFilterText] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState<SortColumn>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [isManageMode, setIsManageMode] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [pendingDeleteCustomer, setPendingDeleteCustomer] = useState<CustomerRecord | null>(null);

  // Add / Edit customer form state
  const [newCustName, setNewCustName] = useState('');
  const [newCustContact, setNewCustContact] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustCell, setNewCustCell] = useState('');
  const [newCustFax, setNewCustFax] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustTaxNo, setNewCustTaxNo] = useState('');
  const [newCustDel1, setNewCustDel1] = useState('');
  const [newCustDel2, setNewCustDel2] = useState('');
  const [newCustArea, setNewCustArea] = useState('');
  const [newCustProvince, setNewCustProvince] = useState('');
  const [newCustCountry, setNewCustCountry] = useState('');

  const toggleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = filterText.toLowerCase().trim();
    const list = !q
      ? [...customers]
      : customers.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.cell.toLowerCase().includes(q)
        );
    list.sort((a, b) => {
      const av = (a[sortCol] || '').toLowerCase();
      const bv = (b[sortCol] || '').toLowerCase();
      const cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [customers, filterText, sortCol, sortDir]);

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId) return null;
    return customers.find((c) => c.id === selectedCustomerId) ?? null;
  }, [customers, selectedCustomerId]);

  if (!isOpen) return null;

  const handleConfirmSelect = () => {
    if (selectedCustomer) {
      onSelectCustomer(selectedCustomer);
      onClose();
    }
  };

  const openAddDrawer = () => {
    setEditingCustomerId(null);
    setNewCustName('');
    setNewCustContact('');
    setNewCustEmail('');
    setNewCustPhone('');
    setNewCustCell('');
    setNewCustFax('');
    setNewCustAddress('');
    setNewCustTaxNo('');
    setNewCustDel1('');
    setNewCustDel2('');
    setNewCustArea('');
    setNewCustProvince('');
    setNewCustCountry('');
    setIsManageMode(true);
  };

  const openEditDrawer = (cust: CustomerRecord) => {
    setEditingCustomerId(cust.id);
    setNewCustName(cust.name || '');
    setNewCustContact(cust.contactPerson || '');
    setNewCustEmail(cust.email || '');
    setNewCustPhone(cust.phone || '');
    setNewCustCell(cust.cell || '');
    setNewCustFax(cust.faxNo || '');
    setNewCustAddress(cust.address || '');
    setNewCustTaxNo(cust.taxRegistrationNo || '');
    setNewCustDel1(cust.deliveryAddress1 || '');
    setNewCustDel2(cust.deliveryAddress2 || '');
    setNewCustArea(cust.areaName || '');
    setNewCustProvince(cust.province || '');
    setNewCustCountry(cust.country || '');
    setIsManageMode(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;

    const record: CustomerRecord = {
      id: editingCustomerId || 'cust-' + Date.now(),
      name: newCustName.trim(),
      contactPerson: newCustContact.trim(),
      email: newCustEmail.trim(),
      phone: newCustPhone.trim(),
      cell: newCustCell.trim(),
      faxNo: newCustFax.trim(),
      address: newCustAddress.trim(),
      taxRegistrationNo: newCustTaxNo.trim(),
      deliveryAddress1: newCustDel1.trim(),
      deliveryAddress2: newCustDel2.trim(),
      areaName: newCustArea.trim(),
      province: newCustProvince.trim(),
      country: newCustCountry.trim(),
    };

    if (editingCustomerId && onUpdateCustomer) {
      onUpdateCustomer(record);
    } else if (onAddCustomer) {
      onAddCustomer(record);
    }
    setSelectedCustomerId(record.id);
    setIsManageMode(false);
    setEditingCustomerId(null);
  };

  const renderSortIndicator = (col: SortColumn) => {
    if (sortCol !== col) return null;
    return (
      <span className="ml-1 text-[9px] text-[#555] leading-none">
        {sortDir === 'asc' ? '▲' : '▼'}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-transparent select-none font-sans text-[12px] text-[#111]">
      {/* Dialog Frame — matched to Original MaxCut 2.9.6.8 Customer Selector */}
      <div className="relative w-[clamp(760px,74vw,1160px)] max-w-[95vw] h-[clamp(540px,83vh,840px)] max-h-[92vh] rounded-[8px] border border-[#a8a8a8] bg-white shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] flex flex-col overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white h-[30px] px-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <MaxCutLogo className="w-4 h-4 rounded-[1px]" />
            <span className="text-[12px] text-[#222] font-normal">
              Customer Selector
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-6 flex items-center justify-center text-[#333] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4 stroke-[1.5]" />
          </button>
        </div>

        {/* Recessed Inner Gray Card */}
        <div className="mx-2.5 flex-1 flex flex-col bg-[#e6e6e6] rounded-[4px] overflow-hidden">
          {/* Metallic Silver Header Banner */}
          <div className="flex items-center bg-gradient-to-b from-[#d9d9d9] via-[#d2d2d2] to-[#c9c9c9] px-3.5 py-2.5 shrink-0">
            <h2 className="text-[22px] font-normal text-[#111] leading-tight">
              Select a Customer
            </h2>
          </div>

          {/* Sub-body: Grid (left) + Detail Panel (right) */}
          <div className="flex-1 flex gap-4 p-3 overflow-hidden">
            {/* Left Column: Customer Grid */}
            <div className="flex-1 min-w-0 flex flex-col border border-[#9eb5cd] bg-white overflow-hidden shadow-[inset_0_1px_1px_rgba(0,0,0,0.05)]">
              {/* Clickable Sortable Header Row */}
              <div className="h-[24px] bg-gradient-to-b from-[#ffffff] via-[#f4f7fb] to-[#e6ecf4] border-b border-[#b8c9db] flex items-center text-[12px] text-[#222] font-normal select-none shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSort('name')}
                  title="Sort by Name"
                  className="w-[34%] min-w-[140px] h-full px-2 border-r border-[#d4dde8] flex items-center justify-center hover:bg-[#e8f2fc] cursor-pointer truncate"
                >
                  <span>Name</span>
                  {renderSortIndicator('name')}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSort('email')}
                  title="Sort by Email"
                  className="w-[26%] min-w-[110px] h-full px-2 border-r border-[#d4dde8] flex items-center justify-center hover:bg-[#e8f2fc] cursor-pointer truncate"
                >
                  <span>Email</span>
                  {renderSortIndicator('email')}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSort('phone')}
                  title="Sort by Phone"
                  className="w-[21%] min-w-[90px] h-full px-2 border-r border-[#d4dde8] flex items-center justify-center hover:bg-[#e8f2fc] cursor-pointer truncate"
                >
                  <span>Phone</span>
                  {renderSortIndicator('phone')}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSort('cell')}
                  title="Sort by Cell"
                  className="flex-1 min-w-[80px] h-full px-2 flex items-center justify-center hover:bg-[#e8f2fc] cursor-pointer truncate"
                >
                  <span>Cell</span>
                  {renderSortIndicator('cell')}
                </button>
              </div>

              {/* Rows List */}
              <div className="flex-1 overflow-y-auto">
                {filteredCustomers.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[#888] italic text-[12px]">
                    No customers found
                  </div>
                ) : (
                  filteredCustomers.map((cust) => {
                    const isSelected = cust.id === selectedCustomerId;
                    return (
                      <div
                        key={cust.id}
                        onClick={() => setSelectedCustomerId(cust.id)}
                        onDoubleClick={() => {
                          setSelectedCustomerId(cust.id);
                          onSelectCustomer(cust);
                          onClose();
                        }}
                        className={`flex items-center h-[23px] text-[12px] cursor-pointer border-y ${
                          isSelected
                            ? 'bg-gradient-to-b from-[#d8efff] to-[#b5dffb] border-[#7eb4ea] text-[#0b3b6b]'
                            : 'border-transparent hover:bg-[#edf6ff] text-[#111]'
                        }`}
                      >
                        <div className="w-[34%] min-w-[140px] px-2 truncate font-normal">
                          {cust.name}
                        </div>
                        <div className="w-[26%] min-w-[110px] px-2 truncate">
                          {cust.email || ''}
                        </div>
                        <div className="w-[21%] min-w-[90px] px-2 truncate">
                          {cust.phone || ''}
                        </div>
                        <div className="flex-1 min-w-[80px] px-2 truncate">
                          {cust.cell || ''}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: User Avatar & Details */}
            <div className="w-[34%] min-w-[235px] max-w-[330px] shrink-0 flex flex-col pt-3 px-2 select-none overflow-hidden">
              {/* Silhouette Avatar Card */}
              <div className="w-[152px] h-[152px] rounded-[10px] bg-[#7a7a7a] flex items-end justify-center mx-auto overflow-hidden shrink-0">
                <svg width="132" height="136" viewBox="0 0 120 124" fill="none">
                  {/* Head */}
                  <ellipse cx="60" cy="40" rx="23" ry="27" fill="#ffffff" />
                  {/* Neck + Shoulders */}
                  <path
                    d="M47 61 L47 73 C31 76 16 86 11 108 L109 108 C104 86 89 76 73 73 L73 61 Z"
                    fill="#ffffff"
                  />
                </svg>
              </div>

              {/* Selected Customer Name */}
              <div className="mt-5 text-[20px] font-normal text-[#222] min-h-[28px] truncate">
                {selectedCustomer?.name || ''}
              </div>

              {/* Detail fields below name */}
              <div className="w-full mt-4 space-y-3 text-[13px] text-[#333]">
                <div className="flex items-baseline gap-3">
                  <span className="w-[66px] text-right text-[#4a4a4a] shrink-0">Address</span>
                  <span className="flex-1 text-[#111] truncate" title={selectedCustomer?.address || ''}>
                    {selectedCustomer?.address || ''}
                  </span>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="w-[66px] text-right text-[#4a4a4a] shrink-0">Email</span>
                  <span className="flex-1 text-[#111] truncate" title={selectedCustomer?.email || ''}>
                    {selectedCustomer?.email || ''}
                  </span>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="w-[66px] text-right text-[#4a4a4a] shrink-0">Cell</span>
                  <span className="flex-1 text-[#111] truncate" title={selectedCustomer?.cell || ''}>
                    {selectedCustomer?.cell || ''}
                  </span>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="w-[66px] text-right text-[#4a4a4a] shrink-0">Phone</span>
                  <span className="flex-1 text-[#111] truncate" title={selectedCustomer?.phone || ''}>
                    {selectedCustomer?.phone || ''}
                  </span>
                </div>
              </div>

              {/* Edit Customer / Remove actions */}
              <div className="mt-6 flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={!selectedCustomer}
                  onClick={() => selectedCustomer && openEditDrawer(selectedCustomer)}
                  className={`text-[13px] underline ${
                    selectedCustomer
                      ? 'text-[#3b78d8] hover:text-[#1d4ed8] cursor-pointer'
                      : 'text-[#8db2e8] cursor-default'
                  }`}
                >
                  Edit Customer
                </button>
                {onDeleteCustomer && selectedCustomer && (
                  <button
                    type="button"
                    onClick={() => setPendingDeleteCustomer(selectedCustomer)}
                    className="text-[12px] text-[#b91c1c] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom White Footer Row */}
        <div className="h-[46px] px-2.5 bg-white flex items-center justify-between gap-4 shrink-0">
          {/* Left: Filter input */}
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter Customer List"
            className="flex-1 max-w-[58%] h-[26px] border border-[#7a7a7a] bg-white px-2 text-[12px] text-[#111] placeholder:italic placeholder:text-[#444] focus:border-[#0078d7] outline-none rounded-[1px]"
          />

          {/* Right: Add / Remove Customers link & Ok / Cancel buttons */}
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={openAddDrawer}
              className="text-[#1a3f99] underline hover:text-[#002d99] text-[12px] cursor-pointer whitespace-nowrap"
            >
              Add / Remove Customers
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!selectedCustomer}
                onClick={handleConfirmSelect}
                className={`min-w-[84px] h-[28px] text-[13px] rounded-[2px] transition ${
                  selectedCustomer
                    ? 'border border-[#adadad] bg-gradient-to-b from-[#f3f3f3] to-[#dcdcdc] hover:from-[#eaf4fc] hover:to-[#d4e8fa] hover:border-[#0078d7] text-[#111] cursor-pointer'
                    : 'border border-[#c0c0c0] bg-[#e6e6e6] text-[#888] cursor-default'
                }`}
              >
                Ok
              </button>

              <button
                type="button"
                onClick={onClose}
                className="min-w-[84px] h-[28px] border border-[#adadad] bg-gradient-to-b from-[#f3f3f3] to-[#dcdcdc] hover:from-[#eaf4fc] hover:to-[#d4e8fa] hover:border-[#0078d7] text-[13px] text-[#111] rounded-[2px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>

        {/* Add / Edit Customer Modal Drawer */}
        {isManageMode && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-[0.5px]">
            <div className="w-[480px] border border-[#707070] bg-[#fbfbfb] shadow-2xl p-4 rounded-[3px] text-[11.5px] max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#ccc] pb-1.5 mb-3 font-bold text-[#111]">
                <span>{editingCustomerId ? 'Edit Customer' : 'Add New Customer'}</span>
                <button
                  type="button"
                  onClick={() => setIsManageMode(false)}
                  className="hover:text-red-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCustomer} className="space-y-1.5">
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Company / Name:*</label>
                  <input
                    type="text"
                    required
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Contact Person:</label>
                  <input
                    type="text"
                    value={newCustContact}
                    onChange={(e) => setNewCustContact(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Email:</label>
                  <input
                    type="email"
                    value={newCustEmail}
                    onChange={(e) => setNewCustEmail(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Phone:</label>
                  <input
                    type="tel"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Cell:</label>
                  <input
                    type="tel"
                    value={newCustCell}
                    onChange={(e) => setNewCustCell(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Fax No:</label>
                  <input
                    type="text"
                    value={newCustFax}
                    onChange={(e) => setNewCustFax(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Billing Address:</label>
                  <input
                    type="text"
                    value={newCustAddress}
                    onChange={(e) => setNewCustAddress(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Tax Reg No:</label>
                  <input
                    type="text"
                    value={newCustTaxNo}
                    onChange={(e) => setNewCustTaxNo(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none focus:border-[#0078d7]"
                  />
                </div>
                <div className="pt-1 border-t border-[#ddd] text-[11px] font-semibold text-[#444]">
                  Default Delivery Details
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Delivery Addr 1:</label>
                  <input
                    type="text"
                    value={newCustDel1}
                    onChange={(e) => setNewCustDel1(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Delivery Addr 2:</label>
                  <input
                    type="text"
                    value={newCustDel2}
                    onChange={(e) => setNewCustDel2(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="w-28 text-right pr-2 shrink-0">Area / Province:</label>
                  <input
                    type="text"
                    placeholder="Area"
                    value={newCustArea}
                    onChange={(e) => setNewCustArea(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Province"
                    value={newCustProvince}
                    onChange={(e) => setNewCustProvince(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none"
                  />
                </div>
                <div className="flex items-center">
                  <label className="w-28 text-right pr-2">Country:</label>
                  <input
                    type="text"
                    value={newCustCountry}
                    onChange={(e) => setNewCustCountry(e.target.value)}
                    className="flex-1 h-[22px] border border-[#7f9db9] bg-white px-2 outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#ddd] mt-3">
                  <button
                    type="submit"
                    className="px-4 py-1 border border-[#0078d7] bg-[#e5f1fb] hover:bg-[#cce4f7] rounded-[2px] font-medium"
                  >
                    {editingCustomerId ? 'Save Changes' : 'Add Customer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsManageMode(false)}
                    className="px-3 py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#d5d5d5] rounded-[2px]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      <MaxCutMessageBox
        isOpen={Boolean(pendingDeleteCustomer)}
        title="Delete Customer"
        message={
          pendingDeleteCustomer
            ? `Are you sure you want to delete ${pendingDeleteCustomer.name} ?`
            : ''
        }
        icon="question"
        buttons="yes_no"
        onConfirm={() => {
          if (pendingDeleteCustomer && onDeleteCustomer) {
            onDeleteCustomer(pendingDeleteCustomer.id);
            setSelectedCustomerId(null);
          }
          setPendingDeleteCustomer(null);
        }}
        onCancel={() => setPendingDeleteCustomer(null)}
      />
    </div>
  );
};
