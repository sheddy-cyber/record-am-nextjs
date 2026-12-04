"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBusiness } from "@/components/app/Business";
import { PersonForm, useQueryParam } from "@/components/app/People";
import Icon from "@/components/ra/Icon";
import { fetchCustomerDetail } from "@/lib/data/people";
import { useLoader } from "@/lib/data/useLoader";

/** Add a customer, or change one (?id=), as the phone's customer-create and customer-edit screens. */
export default function EditCustomerPage() {
  const b = useBusiness();
  const router = useRouter();
  const id = useQueryParam("id");
  const existing = useLoader(id ? `customer:${id}:${b.includeCosts}` : null, () => fetchCustomerDetail(id!, b.business.id, b.includeCosts));
  const c = existing.data?.customer;
  const back = id ? `/app/customers/view?id=${id}` : "/app/customers";

  return (
    <>
      <div className="flex items-center gap-3 mb-6">
        <Link href={back} aria-label="Back" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-[12px] hover:bg-ra-wash">
          <Icon name="arrow-left" size={22} />
        </Link>
        <h1 className="text-[28px] lg:text-[32px] font-semibold tracking-[-0.9px]">{id ? "Edit customer" : "Add customer"}</h1>
      </div>
      {id === undefined || (id && !c) ? (
        <p className="text-[14px] text-ra-stone">{existing.error ? "Couldn't load this customer." : "Loading…"}</p>
      ) : (
        <PersonForm
          kind="customer"
          initial={c ? { id: c.id, name: c.name, phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", notes: c.notes ?? "" } : undefined}
          onSaved={(savedId, synced) => router.push(synced || id ? `/app/customers/view?id=${savedId}` : "/app/customers")}
        />
      )}
    </>
  );
}
