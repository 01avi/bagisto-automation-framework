import { expect, type Page } from "@playwright/test";
import { DatagridPage } from "../DatagridPage";

export interface RoleData {
    name: string;
    description: string;
    permissionType?: "all" | "custom";
    permissions?: string[];
}

export class RolesPage extends DatagridPage {
    /** Bind the role editor to the privileged session. */
    constructor(page: Page) {
        super(page);
    }

    /** Create a role with the selected permissions. */
    async createRole(data: RoleData): Promise<void> {
        await this.openCreateForm();
        await this.permissionTypeSelect.selectOption(
            data.permissionType ?? "all",
        );
        await this.nameInput.fill(data.name);
        await this.descriptionInput.fill(data.description);

        for (const permission of data.permissions ?? []) {
            await this.grantPermission(permission);
        }

        await this.saveButton.click();

        await expect(
            this.flashMessage("Roles Created Successfully"),
        ).toBeVisible();
    }

    /** Submit the blank role form for validation. */
    async submitEmptyCreateForm(): Promise<void> {
        await this.openCreateForm();
        await this.saveButton.click();
    }

    /** Save a new permission for an existing custom role. */
    async addPermission(name: string, permission: string): Promise<void> {
        await this.openEditForm(name);
        await this.grantPermission(permission);
        await this.saveButton.click();

        await expect(
            this.flashMessage("Roles is updated successfully"),
        ).toBeVisible();
    }

    /** Rename a role and confirm the save. */
    async renameRole(name: string, newName: string): Promise<void> {
        await this.openEditForm(name);
        await this.nameInput.fill(newName);
        await this.saveButton.click();

        await expect(
            this.flashMessage("Roles is updated successfully"),
        ).toBeVisible();
    }

    /** Delete the matching role and confirm success. */
    async deleteRole(name: string): Promise<void> {
        await this.openGrid();
        await this.searchFor(name);
        await this.deleteRow(name, "Roles is deleted successfully");
    }

    /** Request deletion without assuming success. */
    async attemptDeleteRole(name: string): Promise<void> {
        await this.openGrid();
        await this.searchFor(name);
        await this.deleteIcon(name).click();
        await this.agreeButton.click();
    }

    /** Clean up roles created by the test. */
    async deleteRolesIfPresent(names: string[]): Promise<void> {
        await this.deleteRowsIfPresent(names, "Roles is deleted successfully");
    }

    /** Check the permission type on the matching row. */
    async expectRoleListed(
        name: string,
        permissionType: string,
    ): Promise<void> {
        await this.expectSearchedRowCount(name, 1);

        await expect(this.row(name)).toContainText(permissionType);
    }

    /** Verify that the role no longer appears. */
    async expectRoleAbsent(name: string): Promise<void> {
        await this.expectSearchedRowCount(name, 0);
    }

    /** Confirm the saved name in the editor. */
    async expectNameInEditForm(name: string): Promise<void> {
        await this.openEditForm(name);
    }

    /** Check the validation feedback. */
    async expectValidationError(message: string): Promise<void> {
        await this.expectValidationMessage(message);
    }

    /** Check the error notification. */
    async expectErrorMessage(message: string): Promise<void> {
        await expect(this.flashMessage(message)).toBeVisible();
    }

    /** Verify that validation kept the form open. */
    async expectStillOnCreateForm(): Promise<void> {
        await expect(this.page).toHaveURL(/settings\/roles\/create/);
    }

    /** Check which permissions the current user can grant. */
    async expectCreateFormGrantsOnly(
        offered: string,
        withheld: string,
    ): Promise<void> {
        await this.openCreateForm();

        await expect(this.permissionInput(offered)).toBeAttached();
        await expect(this.permissionInput(withheld)).toHaveCount(0);
        await expect(this.allPermissionTypeOption).toHaveCount(0);
    }

    /** Match an entire role cell so similar names cannot select a different role. */
    protected override row(name: string) {
        return this.rowWithCell(name);
    }

    /** Return the roles listing path. */
    protected get gridPath(): string {
        return "admin/settings/roles";
    }

    /** Locate the create action. */
    private get createLink() {
        return this.page.getByRole("link", { name: "Create Role" });
    }

    /** Locate the role name. */
    private get nameInput() {
        return this.page.locator('input[name="name"]');
    }

    /** Locate the role description. */
    private get descriptionInput() {
        return this.page.locator('textarea[name="description"]');
    }

    /** Locate the permission scope. */
    private get permissionTypeSelect() {
        return this.page.locator('select[name="permission_type"]');
    }

    /** Locate the unrestricted scope option. */
    private get allPermissionTypeOption() {
        return this.permissionTypeSelect.locator('option[value="all"]');
    }

    /** Locate the save action. */
    private get saveButton() {
        return this.page.getByRole("button", { name: "Save Role" });
    }

    /** Find the permission checkbox by key. */
    private permissionInput(permission: string) {
        return this.page.locator(
            `input[name="permissions[]"][value="${permission}"]`,
        );
    }

    /** Find the clickable permission label. */
    private permissionOption(permission: string) {
        return this.page.locator(
            `label:has(> input[name="permissions[]"][value="${permission}"])`,
        );
    }

    /** Open a blank role form. */
    private async openCreateForm(): Promise<void> {
        await this.openGrid();
        await this.createLink.click();
        await this.openFormPage();

        await expect(this.nameInput).toBeVisible();
    }

    /** Open the named role and verify its identity. */
    private async openEditForm(name: string): Promise<void> {
        await this.openGrid();
        await this.searchFor(name);
        await expect(this.row(name)).toHaveCount(1);
        await this.editIcon(name).click();
        await this.openFormPage();

        await expect(this.nameInput).toHaveValue(name);
    }

    /** Select a permission and verify its checkbox. */
    private async grantPermission(permission: string): Promise<void> {
        await expect(this.permissionInput(permission)).toBeAttached();

        if (!(await this.permissionInput(permission).isChecked())) {
            await this.permissionOption(permission).click();
        }

        await expect(this.permissionInput(permission)).toBeChecked();
    }
}
