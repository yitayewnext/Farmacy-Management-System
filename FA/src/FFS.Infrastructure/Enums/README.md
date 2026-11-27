# Enums

FFS models status and kind values as constant string sets in `FFS.Shared/Constants`
(`BranchKinds`, `StaffStatuses`, `DocumentDefaults`, `SystemPermissions`, …) because they are
persisted as `nvarchar` columns and shared by Api, Implementation and Infrastructure.

There are no C# `enum` types in the backend today. If one is introduced, its entity mapping
and the matching constant set must be converted together, and the enum belongs here.
