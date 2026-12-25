import { expect, Page } from "@playwright/test";
import { BasePage } from "../BasePage";
import type { CustomerCredentials } from "../../utils/customer";

export type { CustomerCredentials };

export type PasswordField = "password" | "confirmPassword";

export class AuthPage extends BasePage {
    /** Bind authentication actions to one browser page. */
    constructor(page: Page) {
        super(page);
    }

    /** Open the registration form. */
    async openSignUpForm(): Promise<void> {
        await this.visit("customer/register");
    }

    /** Create an account and check the configured confirmation message. */
    async register(
        credentials: CustomerCredentials,
        expectedMessage = "Account created successfully.",
    ): Promise<void> {
        await this.openSignUpForm();
        await this.firstNameInput.fill(credentials.firstName);
        await this.lastNameInput.fill(credentials.lastName);
        await this.emailInput.fill(credentials.email);
        await this.passwordInput.fill(credentials.password);
        await this.confirmPasswordInput.fill(credentials.password);

        if (await this.agreementLabel.count()) {
            await this.agreementLabel.click();

            await expect(this.page.locator("input#agreement")).toBeChecked();
        }

        await this.registerButton.click();

        await expect(
            this.page.getByText(expectedMessage).first(),
        ).toBeVisible();
    }

    /** Submit registration data without assuming acceptance. */
    async attemptRegister(
        credentials: CustomerCredentials,
        confirmPassword: string = credentials.password,
    ): Promise<void> {
        await this.openSignUpForm();
        await this.firstNameInput.fill(credentials.firstName);
        await this.lastNameInput.fill(credentials.lastName);
        await this.emailInput.fill(credentials.email);
        await this.passwordInput.fill(credentials.password);
        await this.confirmPasswordInput.fill(confirmPassword);

        if (await this.agreementLabel.count()) {
            await this.agreementLabel.click();
        }

        await this.registerButton.click();
    }

    /** Submit a password reset request. */
    async requestPasswordReset(email: string): Promise<void> {
        await this.visit("customer/forgot-password");
        await this.emailInput.fill(email);
        await this.resetPasswordButton.click();
    }

    /** Wait for the sign-in control instead of unrelated background traffic. */
    async openSignInForm(): Promise<void> {
        await this.visit("customer/login");
        await expect(this.signInButton).toBeVisible();
    }

    /** Fill the customer credentials. */
    async fillSignInForm(email: string, password: string): Promise<void> {
        await this.emailInput.fill(email);
        await this.passwordInput.fill(password);
    }

    /** Submit the current sign-in form. */
    async submitSignInForm(): Promise<void> {
        await this.signInButton.click();
    }

    /** Attempt sign-in without assuming success. */
    async attemptLogin(email: string, password: string): Promise<void> {
        await this.openSignInForm();
        await this.fillSignInForm(email, password);
        await this.submitSignInForm();
    }

    /** Wait for the redirect and the next Vue application to mount. */
    async login(credentials: CustomerCredentials): Promise<void> {
        await this.attemptLogin(credentials.email, credentials.password);

        await this.expectLoginAccepted();

        await this.waitForVueMount();
    }

    /** Leave the customer session and wait for the destination to mount. */
    async logout(): Promise<void> {
        await this.visit("");
        await this.profileMenu.click();
        await this.logoutLink.click();

        await expect(this.page).toHaveURL(/customer\/login|\/$/);

        await this.waitForVueMount();
    }

    /** Fill the specified password field. */
    async typePassword(field: PasswordField, value: string): Promise<void> {
        await this.passwordField(field).fill(value);
    }

    /** Switch visibility on one password field. */
    async togglePasswordVisibility(field: PasswordField): Promise<void> {
        await this.passwordVisibilityToggle(field).click();
    }

    /** Verify navigation away from sign-in. */
    async expectLoginAccepted(): Promise<void> {
        await expect(this.page).not.toHaveURL(/customer\/login/);
    }

    /** Confirm the customer profile belongs to the intended buyer. */
    async expectSignedIn(fullName: string): Promise<void> {
        await this.visit("customer/account/profile");

        await expect(this.page).toHaveURL(/customer\/account\/profile/);

        for (const part of fullName.split(" ")) {
            await expect(
                this.page.getByText(part, { exact: true }),
            ).toBeVisible();
        }
    }

    /** Check that the protected profile redirects to sign-in. */
    async expectSignedOut(): Promise<void> {
        await this.visit("customer/account/profile");

        await expect(this.page).toHaveURL(/customer\/login/);
    }

    /** Verify that the profile menu displays the guest greeting. */
    async expectGuestMenu(): Promise<void> {
        await this.visit("");
        await this.profileMenu.click();

        await expect(this.welcomeGuestText).toBeVisible();
    }

    /** Check the sign-in rejection and current route. */
    async expectLoginRefused(): Promise<void> {
        await expect(this.page).toHaveURL(/customer\/login/);
        await expect(
            this.page
                .getByText("Please check your credentials and try again.")
                .first(),
        ).toBeVisible();
    }

    /** Check the registration rejection and current route. */
    async expectRegistrationRefused(message: string): Promise<void> {
        await expect(this.page).toHaveURL(/customer\/register/);
        await expect(this.page.getByText(message).first()).toBeVisible();
    }

    /** Check the reset confirmation message. */
    async expectResetLinkSent(): Promise<void> {
        await expect(
            this.page
                .getByText(
                    "If this email address is registered, a password reset link has been sent to it.",
                )
                .first(),
        ).toBeVisible();
    }

    /** Verify that the selected password is masked. */
    async expectPasswordMasked(field: PasswordField): Promise<void> {
        await expect(this.passwordVisibilityToggle(field)).toHaveAttribute(
            "aria-pressed",
            "false",
        );
        await expect(this.passwordField(field)).toHaveAttribute(
            "type",
            "password",
        );
    }

    /** Verify the exposed field and its current value. */
    async expectPasswordRevealed(
        field: PasswordField,
        value: string,
    ): Promise<void> {
        await expect(this.passwordVisibilityToggle(field)).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect(this.passwordField(field)).toHaveAttribute("type", "text");
        await expect(this.passwordField(field)).toHaveValue(value);
    }

    /** Locate the customer profile menu. */
    private get profileMenu() {
        return this.page.getByLabel("Profile");
    }

    /** Locate the registration first name. */
    private get firstNameInput() {
        return this.page.getByPlaceholder("First Name");
    }

    /** Locate the registration last name. */
    private get lastNameInput() {
        return this.page.getByPlaceholder("Last Name");
    }

    /** Locate the account email field. */
    private get emailInput() {
        return this.page.getByPlaceholder("email@example.com");
    }

    /** Locate the primary password field. */
    private get passwordInput() {
        return this.page.getByPlaceholder("Password", { exact: true });
    }

    /** Locate the confirmation password field. */
    private get confirmPasswordInput() {
        return this.page.getByPlaceholder("Confirm Password");
    }

    /** Find the visible registration agreement. */
    private get agreementLabel() {
        return this.page
            .locator('label[for="agreement"]')
            .filter({ hasText: /\S/ });
    }

    /** Locate the registration action. */
    private get registerButton() {
        return this.page.getByRole("button", { name: "Register" });
    }

    /** Locate the sign-in action. */
    private get signInButton() {
        return this.page.getByRole("button", { name: "Sign In" });
    }

    /** Locate the password reset action. */
    private get resetPasswordButton() {
        return this.page.getByRole("button", { name: "Reset Password" });
    }

    /** Locate the customer logout action. */
    private get logoutLink() {
        return this.page.getByRole("link", { name: "Logout" });
    }

    /** Locate the anonymous customer greeting. */
    private get welcomeGuestText() {
        return this.page.getByText("Welcome Guest");
    }

    /** Select the password field under test. */
    private passwordField(field: PasswordField) {
        return field === "password"
            ? this.passwordInput
            : this.confirmPasswordInput;
    }

    /** Find the visibility toggle belonging to the selected field. */
    private passwordVisibilityToggle(field: PasswordField) {
        return this.passwordField(field)
            .locator("..")
            .getByRole("button", { name: "Show Password" });
    }
}
