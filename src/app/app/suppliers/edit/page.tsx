"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBusiness } from "@/components/app/Business";
import { PersonForm, useQueryParam } from "@/components/app/People";
import Icon from "@/components/ra/Icon";
import { Notice } from "@/components/ra/ui";
import { fetchSupplierDetail } from "@/lib/data/people";
import { useLoader } from "@/lib/data/useLoader";

/** Add a supplier, or change one (?id=), as the phone's supplier-create and supplier-edit screens. */
export default function EditSupplierPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const existing = useLoader(id && b.canManageStock ? `supplier:${id}` : null, () => fetchSupplierDetail(id!, b.business.id));
  const s = existing.data?.supplier;
  const back = id ? `/app/suppliers/view?id=${id}` : "/app/suppliers";

  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <Link href={back} aria-label="Back" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">{id ? "Edit supplier" : "Add supplier"}</h1>
      </div>
      {!b.canManageStock ? (
        <Notice tone="info">Only the owner or a manager can add or change suppliers.</Notice>
      ) : id === undefined || (id && !s) ? (
        <p className="text-[14px] text-ra-stone">{existing.error ? "Couldn't load this supplier." : "Loading…"}</p>
      ) : (
        <PersonForm
          kind="supplier"
          initial={s ? { id: s.id, name: s.name, phone: s.phone ?? "", email: s.email ?? "", address: s.address ?? "", notes: s.notes ?? "" } : undefined}
          onSaved={(savedId, synced) => router.push(synced || id ? `/app/suppliers/view?id=${savedId}` : "/app/suppliers")}
        />
      )}
    </>
  );
}
