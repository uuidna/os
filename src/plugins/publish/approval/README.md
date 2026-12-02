# publish-approval

Description record (ISO/IEC/IEEE 15289) of the plugin `publish-approval`.

- **Purpose.** Segregation of duties for publishing (ISO/IEC 27001:2022 A.5.3, A.8.32). An author may not publish their own
  document while another approver exists. The sole approver may, and the record of who published (Payload authorship and
  versions) is the compensating control. Every publish by a person names that person (ISO 9001:2015 8.6).
- **Why a plugin of our own.** No Payload package refuses a publish by the document's author.
- **Interfaces.** `publishApproval({ collections, users, isApprover })` is a Payload `Plugin`. By default it guards pages,
  posts and products, and an approver is a user whose roles include `admin`.
- **System publishes.** A scheduled job or a seed has no user. It publishes on the approval of whoever scheduled it.
- **Schema contribution.** `createdBy` and `updatedBy` (Payload authorship) on each guarded collection.
- **Modularity (ISO/IEC 25010), as qpu's MCP practises it.** It imports only `payload`.
