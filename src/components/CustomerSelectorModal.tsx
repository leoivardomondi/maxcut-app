import React, { useState, useMemo } from 'react';
import { X } from 'lucide-react';
import { CustomerRecord } from '../core/types';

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
  const [isManageMode, setIsManageMode] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);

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

  const filteredCustomers = useMemo(() => {
    const q = filterText.toLowerCase().trim();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.cell.toLowerCase().includes(q)
    );
  }, [customers, filterText]);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[0.5px] select-none font-sans text-[11px] text-[#111]">
      {/* Dialog Frame - matches media_1793062437200_0a43a86a.png 1:1 */}
      <div className="w-[clamp(700px,56vw,1040px)] max-w-[95vw] h-[clamp(460px,70vh,760px)] max-h-[92vh] rounded-[4px] border border-[#707070] bg-[#f0f0f0] shadow-[0_8px_32px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2 py-1 border-b border-[#dcdcdc]">
          <div className="flex items-center gap-1.5">
            {/* Colorful 4-quadrant icon */}
            <div className="w-3.5 h-3.5 grid grid-cols-2 grid-rows-2 gap-[1px]">
              <div className="bg-[#e83e8c]" />
              <div className="bg-[#00c0ef]" />
              <div className="bg-[#f39c12]" />
              <div className="bg-[#e67e22]" />
            </div>
            <span className="text-[11.5px] text-[#222] font-normal tracking-wide">
              Customer Selector
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#333] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Dialog Main Content Area */}
        <div className="p-2 flex-1 flex flex-col overflow-hidden">
          {/* Metallic Gray Header Banner */}
          <div className="flex items-center bg-gradient-to-b from-[#e5e5e5] via-[#dadada] to-[#cfcfcf] px-3.5 py-2 border border-[#b8b8b8] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
            <h2 className="text-[20px] font-normal text-[#111] leading-tight">
              Select a Customer
            </h2>
          </div>

          {/* Sub-body: Grid (left) + Detail Panel (right) */}
          <div className="flex-1 flex gap-4 pt-2.5 overflow-hidden">
            {/* Left Column: Customer Grid */}
            <div className="flex-1 flex flex-col border border-[#9eb5cd] bg-white overflow-hidden shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]">
              {/* Header row */}
              <div className="h-[24px] bg-gradient-to-b from-[#f8fafd] to-[#e8eef5] border-b border-[#b8c9db] flex items-center text-[11px] text-[#222] font-normal select-none">
                <div className="w-[170px] px-2.5 border-r border-[#c2d4e7] truncate">
                  Name
                </div>
                <div className="flex-1 px-2.5 border-r border-[#c2d4e7] truncate">
                  Email
                </div>
                <div className="w-[105px] px-2.5 border-r border-[#c2d4e7] truncate">
                  Phone
                </div>
                <div className="w-[95px] px-2.5 truncate">
                  Cell
                </div>
              </div>

              {/* Rows List */}
              <div className="flex-1 overflow-y-auto">
                {filteredCustomers.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[#888] italic text-[11px]">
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
                        className={`flex items-center h-[22px] text-[11px] cursor-pointer border-b border-transparent ${
                          isSelected
                            ? 'bg-[#cce8ff] border-[#7eb4ea] text-[#111]'
                            : 'hover:bg-[#e5f3ff] text-[#111]'
                        }`}
                      >
                        <div className="w-[170px] px-2.5 truncate font-normal">
                          {cust.name}
                        </div>
                        <div className="flex-1 px-2.5 truncate text-[#333]">
                          {cust.email || ''}
                        </div>
                        <div className="w-[105px] px-2.5 truncate text-[#333]">
                          {cust.phone || ''}
                        </div>
                        <div className="w-[95px] px-2.5 truncate text-[#333]">
                          {cust.cell || ''}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: User Avatar & Details */}
            <div className="w-[210px] shrink-0 flex flex-col items-center pt-2 select-none">
              {/* Silhouette Avatar Card */}
              <div className="w-[130px] h-[130px] rounded-[10px] bg-[#756f6f] flex items-center justify-center shadow-xs">
                <svg width="95" height="95" viewBox="0 0 100 100" fill="none">
                  {/* Round head */}
                  <circle cx="50" cy="36" r="20" fill="#ffffff" />
                  {/* Smooth curved body */}
                  <path
                    d="M14 96 C14 68 32 58 50 58 C68 58 86 68 86 96 Z"
                    fill="#ffffff"
                  />
                </svg>
              </div>

              {/* Detail fields below avatar */}
              <div className="w-full mt-4 space-y-2 text-[12px] text-[#222]">
                <div>
                  <div className="text-[#333] font-normal">Address</div>
                  <div className="text-[11px] text-[#555] truncate pl-1">
                    {selectedCustomer?.address || ''}
                  </div>
                </div>

                <div>
                  <div className="text-[#333] font-normal">Email</div>
                  <div className="text-[11px] text-[#555] truncate pl-1">
                    {selectedCustomer?.email || ''}
                  </div>
                </div>

                <div>
                  <div className="text-[#333] font-normal">Cell</div>
                  <div className="text-[11px] text-[#555] truncate pl-1">
                    {selectedCustomer?.cell || ''}
                  </div>
                </div>

                <div>
                  <div className="text-[#333] font-normal">Phone</div>
                  <div className="text-[11px] text-[#555] truncate pl-1">
                    {selectedCustomer?.phone || ''}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Footer Row */}
        <div className="h-[38px] px-3 bg-[#f0f0f0] border-t border-[#d8d8d8] flex items-center justify-between">
          {/* Left: Filter input */}
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter Customer List"
            className="w-[430px] max-w-[55vw] h-[23px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] placeholder:italic placeholder:text-[#555] focus:border-[#0078d7] outline-none rounded-[1px]"
          />

          {/* Right: Add/Edit/Delete & Ok/Cancel buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openAddDrawer}
              className="text-[#0055cc] hover:underline text-[11px] px-1 cursor-pointer"
            >
              Add Customer
            </button>
            <button
              type="button"
              disabled={!selectedCustomer}
              onClick={() => selectedCustomer && openEditDrawer(selectedCustomer)}
              className="text-[#0055cc] hover:underline disabled:text-[#999] text-[11px] px-1 cursor-pointer"
            >
              Edit
            </button>
            {onDeleteCustomer && (
              <button
                type="button"
                disabled={!selectedCustomer}
                onClick={() => {
                  if (!selectedCustomer) return;
                  if (window.confirm(`Delete customer "${selectedCustomer.name}"?`)) {
                    onDeleteCustomer(selectedCustomer.id);
                    setSelectedCustomerId(null);
                  }
                }}
                className="text-[#b91c1c] hover:underline disabled:text-[#999] text-[11px] px-1 mr-2 cursor-pointer"
              >
                Delete
              </button>
            )}

            <button
              type="button"
              disabled={!selectedCustomer}
              onClick={handleConfirmSelect}
              className={`w-[75px] h-[23px] text-[11px] rounded-[2px] transition ${
                selectedCustomer
                  ? 'border border-[#707070] bg-gradient-to-b from-[#f4f4f4] to-[#dedede] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[#111] cursor-pointer shadow-xs'
                  : 'border border-[#b8b8b8] bg-[#e4e4e4] text-[#888] cursor-default'
              }`}
            >
              Ok
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-[75px] h-[23px] border border-[#707070] bg-gradient-to-b from-[#f4f4f4] to-[#dedede] hover:bg-[#e5f1fb] text-[11px] text-[#111] rounded-[2px] cursor-pointer shadow-xs"
            >
              Cancel
            </button>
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
    </div>
  );
};
