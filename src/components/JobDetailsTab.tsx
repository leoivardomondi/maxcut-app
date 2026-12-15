import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../store/useProjectStore';
import { getCurrencyConfig } from '../core/currency';
import { CustomerRecord } from '../core/types';
import { searchOdooQuotationCustomers } from '../core/odooClient';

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
    customers,
  } = useProjectStore();

  const odooEnabled = Boolean(settings.odooAddon?.enabled);
  const odooConfigured = Boolean(
    odooEnabled && settings.odooAddon?.serverUrl?.trim() && settings.odooAddon?.apiKey?.trim()
  );

  // Live type-ahead customer search state (when Odoo Addon is active)
  const [activeSearchField, setActiveSearchField] = useState<'customerName' | 'contactPerson' | null>(null);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [remoteMatches, setRemoteMatches] = useState<CustomerRecord[]>([]);
  const [remoteSearching, setRemoteSearching] = useState(false);
  const searchSeqRef = useRef(0);

  const activeQuery = (
    activeSearchField === 'customerName'
      ? jobDetails.customerName ?? ''
      : activeSearchField === 'contactPerson'
        ? jobDetails.contactPerson ?? ''
        : ''
  ).trim();

  const localMatches = useMemo(() => {
    if (!odooEnabled || !activeSearchField || !activeQuery) return [];
    const q = activeQuery.toLowerCase();
    const prefix: CustomerRecord[] = [];
    const contains: CustomerRecord[] = [];
    for (const c of customers) {
      const nameL = (c.name || '').toLowerCase();
      const contactL = (c.contactPerson || '').toLowerCase();
      const phoneL = (c.phone || '').toLowerCase();
      const cellL = (c.cell || '').toLowerCase();
      const emailL = (c.email || '').toLowerCase();
      if (nameL.startsWith(q) || contactL.startsWith(q)) {
        prefix.push(c);
      } else if (
        nameL.includes(q) ||
        contactL.includes(q) ||
        phoneL.includes(q) ||
        cellL.includes(q) ||
        emailL.includes(q)
      ) {
        contains.push(c);
      }
    }
    return [...prefix, ...contains].slice(0, 12);
  }, [odooEnabled, activeSearchField, activeQuery, customers]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [activeQuery, activeSearchField]);

  useEffect(() => {
    if (!odooConfigured || !activeSearchField || activeQuery.length < 2) {
      setRemoteMatches([]);
      setRemoteSearching(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    const timer = window.setTimeout(() => {
      setRemoteSearching(true);
      void searchOdooQuotationCustomers(settings.odooAddon!, activeQuery)
        .then((rows) => {
          if (searchSeqRef.current !== seq) return;
          setRemoteMatches(
            rows.map((r) => ({
              id: `customer-odoo-${r.id}`,
              odooPartnerId: r.id,
              name: r.name,
              email: '',
              phone: '',
              cell: '',
              address: '',
            }))
          );
        })
        .catch(() => {
          if (searchSeqRef.current === seq) setRemoteMatches([]);
        })
        .finally(() => {
          if (searchSeqRef.current === seq) setRemoteSearching(false);
        });
    }, 320);
    return () => {
      window.clearTimeout(timer);
    };
  }, [odooConfigured, activeSearchField, activeQuery, settings.odooAddon]);

  const combinedMatches = useMemo(() => {
    const seenPartnerIds = new Set<number>();
    const seenNames = new Set<string>();
    const out: (CustomerRecord & { fromLiveOdoo?: boolean })[] = [];
    for (const c of localMatches) {
      if (c.odooPartnerId) seenPartnerIds.add(c.odooPartnerId);
      seenNames.add(c.name.trim().toLowerCase());
      out.push(c);
    }
    for (const r of remoteMatches) {
      if (r.odooPartnerId && seenPartnerIds.has(r.odooPartnerId)) continue;
      if (seenNames.has(r.name.trim().toLowerCase())) continue;
      out.push({ ...r, fromLiveOdoo: true });
    }
    return out
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .slice(0, 12);
  }, [localMatches, remoteMatches]);

  const applySelectedCustomer = (customer: CustomerRecord) => {
    setJobDetails((prev) => ({
      ...prev,
      customerName: customer.name,
      contactPerson: customer.contactPerson || customer.name,
      email: customer.email || prev.email || '',
      phone: customer.phone || prev.phone || '',
      cell: customer.cell || prev.cell || '',
      faxNo: customer.faxNo || prev.faxNo || '',
      address: customer.address || prev.address || '',
      taxRegistrationNo: customer.taxRegistrationNo || prev.taxRegistrationNo || '',
      deliveryAddress1: customer.deliveryAddress1 || prev.deliveryAddress1,
      deliveryAddress2: customer.deliveryAddress2 || prev.deliveryAddress2,
      areaName: customer.areaName || prev.areaName,
      areaCode: customer.areaCode || prev.areaCode,
      province: customer.province || prev.province,
      country: customer.country || prev.country,
      gpsCoords: customer.gpsCoords || prev.gpsCoords,
    }));
    setSettings((s) => ({ ...s, customerName: customer.name }));
    setActiveSearchField(null);
  };

  const handleCustomerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!odooEnabled || !combinedMatches.length) {
      if (e.key === 'Escape') setActiveSearchField(null);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(combinedMatches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = combinedMatches[highlightIdx] || combinedMatches[0];
      if (target) applySelectedCustomer(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setActiveSearchField(null);
    }
  };

  const renderSuggestionsDropdown = (field: 'customerName' | 'contactPerson') => {
    if (!odooEnabled || activeSearchField !== field || !activeQuery) return null;
    if (!combinedMatches.length && !remoteSearching) return null;
    return (
      <div className="absolute left-0 right-0 top-full mt-[1px] z-40 max-h-[200px] overflow-y-auto border border-[#7f9db9] bg-white shadow-md text-[11.5px]">
        {combinedMatches.map((c, idx) => (
          <button
            key={`${c.id}-${idx}`}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applySelectedCustomer(c);
            }}
            className={`w-full px-2 py-1 text-left flex items-center justify-between gap-2 cursor-pointer border-b border-[#f0f0f0] last:border-b-0 ${
              idx === highlightIdx ? 'bg-[#cce8ff] text-[#000]' : 'bg-white hover:bg-[#e5f1fb] text-[#111]'
            }`}
          >
            <div className="min-w-0 truncate">
              <span className="font-medium">{c.name}</span>
              {(c.cell || c.phone) && (
                <span className="ml-2 text-[10.5px] text-[#555]">{c.cell || c.phone}</span>
              )}
            </div>
            {(c.odooPartnerId || c.fromLiveOdoo) && (
              <span className="px-1 py-0.2 rounded bg-[#f3e8ff] text-[#714B67] text-[9.5px] shrink-0">
                Odoo
              </span>
            )}
          </button>
        ))}
        {remoteSearching && (
          <div className="px-2 py-1 text-[10.5px] text-[#666] italic bg-[#fafafa]">
            Searching Odoo customers…
          </div>
        )}
      </div>
    );
  };

  const updateField = (key: keyof typeof jobDetails, value: any) => {
    setJobDetails((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'jobCode') {
        if (!prev.originalJobCode && prev.jobCode && prev.jobCode !== 'New Job') {
          next.originalJobCode = prev.jobCode;
        }
        if (!prev.odooLink && (!prev.jobName || prev.jobName === 'New Job' || prev.jobName === prev.jobCode)) {
          next.jobName = value;
        }
      }
      return next;
    });

    if (key === 'jobName') {
      setSettings((s) => ({ ...s, projectTitle: value || 'New Job' }));
    }
    if (key === 'customerName') {
      setSettings((s) => ({ ...s, customerName: value }));
    }
  };

  const datePickerRef = useRef<HTMLInputElement | null>(null);
  const currencySymbol = getCurrencyConfig(settings).symbol;
  const fieldPair = 'grid grid-cols-1 items-center gap-x-4 gap-y-1 min-[640px]:grid-cols-2';
  const fieldLabel = 'w-36 shrink-0 whitespace-nowrap pr-2 text-right text-[#111]';
  const leftFieldLabel = `${fieldLabel} min-[640px]:w-[116px]`;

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
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-job-code" className={leftFieldLabel}>Job Code</label>
              <input
                id="job-details-job-code"
                type="text"
                value={jobDetails.jobCode ?? jobDetails.jobName ?? ''}
                onChange={(e) => updateField('jobCode', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (jobDetails.originalJobCode) {
                    setJobDetails((prev) => ({
                      ...prev,
                      jobCode: prev.originalJobCode || prev.jobCode,
                    }));
                    return;
                  }
                  const auto = settings.autoJobCode || {
                    enabled: true,
                    prefix: '',
                    counter: 1,
                    suffix: '',
                  };
                  const generated = `${auto.prefix}${auto.counter}${auto.suffix}`;
                  setJobDetails((prev) => ({
                    ...prev,
                    jobCode: generated,
                    originalJobCode: generated,
                  }));
                  setSettings((prev) => ({
                    ...prev,
                    autoJobCode: {
                      ...(prev.autoJobCode || auto),
                      counter: auto.counter + 1,
                    },
                  }));
                }}
                title={
                  jobDetails.originalJobCode
                    ? `Restore original Job Code (${jobDetails.originalJobCode})`
                    : 'Generate Job Code'
                }
                aria-label="Restore or generate Job Code"
                className="ml-1 w-[22px] h-[21px] shrink-0 border border-[#adadad] bg-gradient-to-b from-[#f5f5f5] to-[#e1e1e1] hover:from-[#e8f1fb] hover:to-[#cde4fc] hover:border-[#0078d7] text-[12px] leading-none text-[#222] flex items-center justify-center cursor-pointer rounded-[1px]"
              >
                ↻
              </button>
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-date-required" className={fieldLabel}>Date Required</label>
              <div className="flex min-w-0 flex-1 items-center">
                <input
                  id="job-details-date-required"
                  type="text"
                  value={jobDetails.dateRequired ?? ''}
                  onChange={(e) => updateField('dateRequired', e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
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
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-quote-number" className={leftFieldLabel}>Quote Number</label>
              <input
                id="job-details-quote-number"
                type="text"
                value={jobDetails.quoteNumber ?? ''}
                onChange={(e) => updateField('quoteNumber', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-invoice-number" className={fieldLabel}>Invoice Number</label>
              <input
                id="job-details-invoice-number"
                type="text"
                value={jobDetails.invoiceNumber ?? ''}
                onChange={(e) => updateField('invoiceNumber', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Job Reference (Full Width) */}
          <div className="flex min-w-0 items-center">
            <label htmlFor="job-details-job-reference" className={leftFieldLabel}>Job Reference</label>
            <input
              id="job-details-job-reference"
              type="text"
              value={jobDetails.jobReference ?? ''}
              onChange={(e) => updateField('jobReference', e.target.value)}
              className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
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
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-customer-name" className={leftFieldLabel}>Customer</label>
              <div className="relative flex min-w-0 flex-1 items-center">
                <input
                  id="job-details-customer-name"
                  type="text"
                  autoComplete="off"
                  value={jobDetails.customerName ?? ''}
                  onFocus={() => {
                    if (odooEnabled) setActiveSearchField('customerName');
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setActiveSearchField((cur) => (cur === 'customerName' ? null : cur));
                    }, 120);
                  }}
                  onKeyDown={handleCustomerKeyDown}
                  onChange={(e) => {
                    updateField('customerName', e.target.value);
                    if (odooEnabled) setActiveSearchField('customerName');
                  }}
                  placeholder={odooEnabled ? 'Type to search Odoo / MaxCut customers…' : undefined}
                  className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
                />
                <button
                  type="button"
                  title="Browse Customers"
                  onClick={onOpenCustomerSelector}
                  className="w-[24px] h-[21px] border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#dcdcdc] hover:bg-[#e0e0e0] font-bold text-[11px] text-[#333] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  ...
                </button>
                {renderSuggestionsDropdown('customerName')}
              </div>
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-tax-registration-no" className={fieldLabel}>Tax Registration No</label>
              <input
                id="job-details-tax-registration-no"
                type="text"
                value={jobDetails.taxRegistrationNo ?? ''}
                onChange={(e) => updateField('taxRegistrationNo', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 2: Client Name | Cell */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-contact-person" className={leftFieldLabel}>Client Name</label>
              <div className="relative flex min-w-0 flex-1 items-center">
                <input
                  id="job-details-contact-person"
                  type="text"
                  autoComplete="off"
                  value={jobDetails.contactPerson ?? ''}
                  onFocus={() => {
                    if (odooEnabled) setActiveSearchField('contactPerson');
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setActiveSearchField((cur) => (cur === 'contactPerson' ? null : cur));
                    }, 120);
                  }}
                  onKeyDown={handleCustomerKeyDown}
                  onChange={(e) => {
                    updateField('contactPerson', e.target.value);
                    if (odooEnabled) setActiveSearchField('contactPerson');
                  }}
                  placeholder={odooEnabled ? 'Type to search customer / client…' : undefined}
                  className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
                />
                {renderSuggestionsDropdown('contactPerson')}
              </div>
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-cell" className={fieldLabel}>Cell</label>
              <input
                id="job-details-cell"
                type="text"
                value={jobDetails.cell ?? ''}
                onChange={(e) => updateField('cell', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Address | Phone No */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-address" className={leftFieldLabel}>Address</label>
              <input
                id="job-details-address"
                type="text"
                value={jobDetails.address ?? ''}
                onChange={(e) => updateField('address', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-phone" className={fieldLabel}>Phone No</label>
              <input
                id="job-details-phone"
                type="text"
                value={jobDetails.phone ?? ''}
                onChange={(e) => updateField('phone', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 4: Email | Fax No */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-email" className={leftFieldLabel}>Email</label>
              <input
                id="job-details-email"
                type="text"
                value={jobDetails.email ?? ''}
                onChange={(e) => updateField('email', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-fax-no" className={fieldLabel}>Fax No</label>
              <input
                id="job-details-fax-no"
                type="text"
                value={jobDetails.faxNo ?? ''}
                onChange={(e) => updateField('faxNo', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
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
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-delivery-address1" className={leftFieldLabel}>Address 1</label>
              <input
                id="job-details-delivery-address1"
                type="text"
                value={jobDetails.deliveryAddress1 ?? ''}
                onChange={(e) => updateField('deliveryAddress1', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-province" className={fieldLabel}>Province</label>
              <input
                id="job-details-province"
                type="text"
                value={jobDetails.province ?? ''}
                onChange={(e) => updateField('province', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 2: Address 2 | Country */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-delivery-address2" className={leftFieldLabel}>Address 2</label>
              <input
                id="job-details-delivery-address2"
                type="text"
                value={jobDetails.deliveryAddress2 ?? ''}
                onChange={(e) => updateField('deliveryAddress2', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-country" className={fieldLabel}>Country</label>
              <input
                id="job-details-country"
                type="text"
                value={jobDetails.country ?? ''}
                onChange={(e) => updateField('country', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 3: Area Name | GPS Co-ords */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-area-name" className={leftFieldLabel}>Area Name</label>
              <input
                id="job-details-area-name"
                type="text"
                value={jobDetails.areaName ?? ''}
                onChange={(e) => updateField('areaName', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-gps-coords" className={fieldLabel}>GPS Co-ords</label>
              <input
                id="job-details-gps-coords"
                type="text"
                value={jobDetails.gpsCoords ?? ''}
                onChange={(e) => updateField('gpsCoords', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
          </div>

          {/* Row 4: Area Code | Charge */}
          <div className={fieldPair}>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-area-code" className={leftFieldLabel}>Area Code</label>
              <input
                id="job-details-area-code"
                type="text"
                value={jobDetails.areaCode ?? ''}
                onChange={(e) => updateField('areaCode', e.target.value)}
                className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
              />
            </div>
            <div className="flex min-w-0 items-center">
              <label htmlFor="job-details-delivery-charge" className={fieldLabel}>Charge ({currencySymbol})</label>
              <div className="flex min-w-0 flex-1 items-center">
                <input
                  id="job-details-delivery-charge"
                  type="number"
                  step="10"
                  min={0}
                  value={jobDetails.deliveryCharge || 0}
                  onChange={(e) => {
                    const num = parseFloat(e.target.value);
                    updateField('deliveryCharge', Number.isFinite(num) && num >= 0 ? num : 0);
                  }}
                  className="min-w-0 flex-1 h-[21px] border border-[#7f9db9] border-r-0 bg-white px-1.5 py-0 text-[12px] text-[#111] focus:border-[#3399ff] outline-none"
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
