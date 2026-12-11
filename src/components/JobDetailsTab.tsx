import React, { useRef } from 'react';
import { useProjectStore } from '../store/useProjectStore';
import { getCurrencyConfig } from '../core/currency';

interface JobDetailsTabProps {
  onOpenCustomerSelector?: () => void;
  onOpenSendToOdoo?: () => void;
}

export const JobDetailsTab: React.FC<JobDetailsTabProps> = ({
  onOpenCustomerSelector,
  onOpenSendToOdoo,
}) => {
  const {
    jobDetails,
    setJobDetails,
    setSettings,
    settings,
  } = useProjectStore();

  const updateField = (key: keyof typeof jobDetails, value: any) => {
    setJobDetails((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'jobCode') {
        next.jobName = value;
      }
      return next;
    });

    if (key === 'jobCode' || key === 'jobName') {
      setSettings((s) => ({ ...s, projectTitle: value || 'New Job' }));
    }
    if (key === 'customerName') {
      setSettings((s) => ({ ...s, customerName: value }));
    }
  };

  const datePickerRef = useRef<HTMLInputElement | null>(null);
  const currencySymbol = getCurrencyConfig(settings).symbol;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#ffffff] text-[#000] font-sans text-[12px] select-none p-[4px] gap-[5px] overflow-y-auto">
      {/* Optional Odoo Addon Link Strip (visible only when Odoo Addon is enabled) */}
      {settings.odooAddon?.enabled && (
        <div className="border border-[#714B67]/60 rounded-[2px] bg-[#faf5ff] px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-[11.5px]">
            <span className="px-1.5 py-0.5 rounded bg-[#714B67] text-white text-[10px] font-semibold">
              Odoo v20
            </span>
            {jobDetails.odooLink ? (
              <span>
                Linked Quotation / SO: <strong className="text-[#714B67]">{jobDetails.odooLink.orderName}</strong>{' '}
                ({jobDetails.odooLink.orderState || 'draft'})
                {jobDetails.odooLink.lastSyncedAt
                  ? ` · Synced ${new Date(jobDetails.odooLink.lastSyncedAt).toLocaleString()}`
                  : ''}
              </span>
            ) : (
              <span className="text-[#555]">Not linked to an Odoo Quotation / Sales Order yet.</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenSendToOdoo?.()}
            className="px-2.5 h-[22px] border border-[#714B67] bg-white hover:bg-[#f3e8ff] text-[#714B67] font-semibold text-[11px] rounded-[2px] cursor-pointer shrink-0"
          >
            {jobDetails.odooLink ? 'Manage Link / Send to Odoo' : 'Link Odoo Quotation...'}
          </button>
        </div>
      )}

      {/* 1. Job Details Group */}
      <div className="border border-[#444444] rounded-[2px] bg-[#efefef] shadow-none flex flex-col shrink-0">
        <div className="mc-dock-header px-[6px] h-[22px] flex items-center font-normal text-[12px] text-[#000]">
          Job Details
        </div>
        <div className="px-3 py-1.5 space-y-1 text-[12px]">
          {/* Row 1: Job Code | Date Required */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Job Code</label>
              <input
                type="text"
                value={jobDetails.jobCode ?? jobDetails.jobName ?? ''}
                onChange={(e) => updateField('jobCode', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">Date Required</label>
              <div className="flex-1 flex items-center">
                <input
                  type="text"
                  value={jobDetails.dateRequired ?? ''}
                  onChange={(e) => updateField('dateRequired', e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className="flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
                />
                <input
                  ref={datePickerRef}
                  type="date"
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.value) updateField('dateRequired', e.target.value);
                  }}
                />
                <button
                  type="button"
                  title="Pick Date"
                  onClick={() => {
                    const el = datePickerRef.current;
                    if (!el) return;
                    if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
                      (el as HTMLInputElement & { showPicker: () => void }).showPicker();
                    } else {
                      el.click();
                    }
                  }}
                  className="w-[22px] h-[21px] border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#d6d6d6] hover:bg-[#e0e0e0] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5">
                    <rect x="1" y="2" width="14" height="13" rx="1" fill="#fff" stroke="#444" strokeWidth="1" />
                    <rect x="1" y="2" width="14" height="4" fill="#c00" />
                    <text x="8" y="12" fontSize="7" fontWeight="bold" textAnchor="middle" fill="#111">15</text>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Quote Number | Invoice Number */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Quote Number</label>
              <input
                type="text"
                value={jobDetails.quoteNumber ?? ''}
                onChange={(e) => updateField('quoteNumber', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">Invoice Number</label>
              <input
                type="text"
                value={jobDetails.invoiceNumber ?? ''}
                onChange={(e) => updateField('invoiceNumber', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Job Reference (Full Width) */}
          <div className="flex items-center">
            <label className="w-24 text-right pr-2 text-[#111] shrink-0">Job Reference</label>
            <input
              type="text"
              value={jobDetails.jobReference ?? ''}
              onChange={(e) => updateField('jobReference', e.target.value)}
              className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
            />
          </div>
        </div>
      </div>

      {/* 2. Customer Details Group */}
      <div className="border border-[#444444] rounded-[2px] bg-[#efefef] shadow-none flex flex-col shrink-0">
        <div className="mc-dock-header px-[6px] h-[22px] flex items-center font-normal text-[12px] text-[#000]">
          Customer Details
        </div>
        <div className="px-3 py-1.5 space-y-1 text-[12px]">
          {/* Row 1: Customer [...] | Tax Registration No */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Customer</label>
              <div className="flex-1 flex items-center">
                <input
                  type="text"
                  value={jobDetails.customerName ?? ''}
                  onChange={(e) => updateField('customerName', e.target.value)}
                  className="flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
                />
                <button
                  type="button"
                  title="Browse Customers"
                  onClick={onOpenCustomerSelector}
                  className="w-[24px] h-[21px] border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#dcdcdc] hover:bg-[#e0e0e0] font-bold text-[11px] text-[#333] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  ...
                </button>
              </div>
            </div>
            <div className="flex items-center">
              <label className="w-36 text-right pr-2 text-[#111] shrink-0">Tax Registration No</label>
              <input
                type="text"
                value={jobDetails.taxRegistrationNo ?? ''}
                onChange={(e) => updateField('taxRegistrationNo', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 2: Client Name | Cell */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Client Name</label>
              <input
                type="text"
                value={jobDetails.contactPerson ?? ''}
                onChange={(e) => updateField('contactPerson', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-36 text-right pr-2 text-[#111] shrink-0">Cell</label>
              <input
                type="text"
                value={jobDetails.cell ?? ''}
                onChange={(e) => updateField('cell', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Address | Phone No */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Address</label>
              <input
                type="text"
                value={jobDetails.address ?? ''}
                onChange={(e) => updateField('address', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-36 text-right pr-2 text-[#111] shrink-0">Phone No</label>
              <input
                type="text"
                value={jobDetails.phone ?? ''}
                onChange={(e) => updateField('phone', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 4: Email | Fax No */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Email</label>
              <input
                type="text"
                value={jobDetails.email ?? ''}
                onChange={(e) => updateField('email', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-36 text-right pr-2 text-[#111] shrink-0">Fax No</label>
              <input
                type="text"
                value={jobDetails.faxNo ?? ''}
                onChange={(e) => updateField('faxNo', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Delivery Details Group */}
      <div className="border border-[#444444] rounded-[2px] bg-[#efefef] shadow-none flex flex-col shrink-0">
        <div className="mc-dock-header px-[6px] h-[22px] flex items-center font-normal text-[12px] text-[#000]">
          Delivery Details
        </div>
        <div className="px-3 py-1.5 space-y-1 text-[12px]">
          {/* Row 1: Address 1 | Province */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Address 1</label>
              <input
                type="text"
                value={jobDetails.deliveryAddress1 ?? ''}
                onChange={(e) => updateField('deliveryAddress1', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">Province</label>
              <input
                type="text"
                value={jobDetails.province ?? ''}
                onChange={(e) => updateField('province', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 2: Address 2 | Country */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Address 2</label>
              <input
                type="text"
                value={jobDetails.deliveryAddress2 ?? ''}
                onChange={(e) => updateField('deliveryAddress2', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">Country</label>
              <input
                type="text"
                value={jobDetails.country ?? ''}
                onChange={(e) => updateField('country', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Area Name | GPS Co-ords */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Area Name</label>
              <input
                type="text"
                value={jobDetails.areaName ?? ''}
                onChange={(e) => updateField('areaName', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">GPS Co-ords</label>
              <input
                type="text"
                value={jobDetails.gpsCoords ?? ''}
                onChange={(e) => updateField('gpsCoords', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 4: Area Code | Charge */}
          <div className="grid grid-cols-2 gap-4 items-center">
            <div className="flex items-center">
              <label className="w-24 text-right pr-2 text-[#111] shrink-0">Area Code</label>
              <input
                type="text"
                value={jobDetails.areaCode ?? ''}
                onChange={(e) => updateField('areaCode', e.target.value)}
                className="flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex items-center">
              <label className="w-28 text-right pr-2 text-[#111] shrink-0">Charge ({currencySymbol})</label>
              <div className="flex-1 flex items-center">
                <input
                  type="number"
                  step="10"
                  min={0}
                  value={jobDetails.deliveryCharge || 0}
                  onChange={(e) => {
                    const num = parseFloat(e.target.value);
                    updateField('deliveryCharge', Number.isFinite(num) && num >= 0 ? num : 0);
                  }}
                  className="flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
                />
                <div className="flex flex-col border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#dcdcdc] w-[16px] h-[21px] shrink-0 divide-y divide-[#a0a0a0]">
                  <button
                    type="button"
                    onClick={() => updateField('deliveryCharge', (jobDetails.deliveryCharge || 0) + 10)}
                    className="flex-1 flex items-center justify-center hover:bg-[#cce8ff] text-[7px] text-[#333] cursor-pointer leading-none"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('deliveryCharge', Math.max(0, (jobDetails.deliveryCharge || 0) - 10))}
                    className="flex-1 flex items-center justify-center hover:bg-[#cce8ff] text-[7px] text-[#333] cursor-pointer leading-none"
                  >
                    ▼
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Job Notes & Status */}
      <div className="border border-[#444444] rounded-[2px] bg-[#ffffff] shadow-none flex-1 flex flex-col min-h-[110px]">
        <div className="mc-dock-header px-[6px] h-[22px] font-normal text-[12px] text-[#000] flex items-center justify-between">
          <span>Job Notes</span>
          <div className="flex items-center gap-3 text-[11px]">
            <button
              type="button"
              onClick={() => updateField('deliveryAddress1', jobDetails.address || '')}
              className="text-[#0028c8] hover:underline cursor-pointer"
            >
              Copy Billing → Delivery
            </button>
            <label className="flex items-center gap-1">
              <span>Status:</span>
              <select
                value={jobDetails.status || 'Draft'}
                onChange={(e) => updateField('status', e.target.value)}
                className="h-[18px] border border-[#8e8e8e] bg-white px-1 text-[11px]"
              >
                <option value="Draft">Draft</option>
                <option value="Quoted">Quoted</option>
                <option value="In Production">In Production</option>
                <option value="Completed">Completed</option>
              </select>
            </label>
          </div>
        </div>
        <div className="flex-1 flex flex-col min-h-0">
          <textarea
            value={jobDetails.notes ?? ''}
            onChange={(e) => updateField('notes', e.target.value)}
            className="flex-1 w-full min-h-[75px] bg-white p-2 text-[12px] text-[#111] outline-none resize-none font-sans"
          />
        </div>
      </div>
    </div>
  );
};
