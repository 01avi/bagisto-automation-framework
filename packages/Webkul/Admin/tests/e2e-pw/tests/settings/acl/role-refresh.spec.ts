import { randomUUID } from "node:crypto";
import { test } from "../../../setup";
import { RestrictedAdminPage } from "../../../pages/admin/acl/RestrictedAdminPage";
import { MODULE_PROBES } from "../../../pages/admin/acl/routes";
import { RolesPage } from "../../../pages/admin/settings/RolesPage";
import { UsersPage } from "../../../pages/admin/settings/UsersPage";

test(
    "an active dashboard user gains catalog access after a role update while sales stays restricted",
    { tag: "@smoke" },
    async ({ adminPage, page, factory, resources }) => {
        test.setTimeout(180000);
        const roles = new RolesPage(adminPage);
        const users = new UsersPage(adminPage);
        const restricted = new RestrictedAdminPage(page);
        const email = factory.buyerEmail();
        const role = "Catalog " + email.split("@")[0];
        const password = randomUUID() + "Aa1!";

        resources.defer(async () => {
            await roles.deleteRolesIfPresent([role]);
            await roles.expectRoleAbsent(role);
        });
        await roles.createRole({
            name: role,
            description: "Catalog access verification",
            permissionType: "custom",
            permissions: ["dashboard"],
        });
        resources.defer(async () => {
            await users.deleteUsersIfPresent([email]);
            await users.expectUserAbsent(email);
        });
        await users.createUser({
            name: "Catalog Reviewer",
            email,
            password,
            role,
            active: true,
        });
        await restricted.login(email, password);
        await restricted.expectRouteAllowed(MODULE_PROBES.dashboard);
        await restricted.expectRouteDenied(MODULE_PROBES.catalog);

        await roles.addPermission(role, "catalog.products");
        await restricted.expectRouteAllowed(MODULE_PROBES.catalog);
        await restricted.expectRouteDenied(MODULE_PROBES.sales);
    },
);
