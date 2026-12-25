<script setup lang="ts">
defineProps<{ name: string }>();
const shapes: Record<string, string> = {
    Overview: "M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z",
    Explorer: "M3 5h7l2 3h9v12H3z M7 12h5m-5 4h8",
    Execution: "M7 4l13 8-13 8z",
    Live: "M3 5h18v14H3z M7 9l3 3-3 3m6 0h4",
    Report: "M5 3h10l4 4v14H5zM9 11h6m-6 4h4",
    Investigation: "M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5",
    Coverage: "M4 20V10h3v10z M11 20V4h3v16z M18 20v-7h3v7z",
    History: "M3 5v5h5M3 10a9 9 0 1 1 1 7 M12 7v5l4 2",
    Environments: "M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1",
    Settings: "M3 7h4m4 0h10M3 17h10m4 0h4 M7 4h4v6H7zM13 14h4v6h-4z",
    Theme: "M21 14A9 9 0 1 1 10 3a9 9 0 0 0 11 11z",
    Menu: "M4 6h16M4 12h16M4 18h16",
};
</script>
<template>
    <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
        <path :d="shapes[name]" />
    </svg>
</template>
