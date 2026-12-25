const $ = selector => document.querySelector(selector)
const sections = Array.from(document.querySelectorAll("section"))
const links = sections.map((section, i) => {
    const link = document.createElement("a")
    link.href = "#" + section.id
    link.textContent = i ? String(i).padStart(2,"0") + "   " + section.querySelector("h2").textContent : "Welcome"
    link.onclick = () => {
        $("#find").value = ""
        search()
    }
    $("nav").append(link)
    return link
})
function search() {
    const term = $("#find").value.toLowerCase().trim()
    links.forEach((link,i) => link.hidden = !sections[i].textContent.toLowerCase().includes(term))
    $("#feedback").textContent = links.every(link => link.hidden) ? "No topic found. Try pilot or retries." : ""
}
function current() {
    const visible = sections.findLastIndex(section => section.getBoundingClientRect().top <= 115)
    links.forEach((link,i) => {
        if (i === Math.max(0,visible)) link.setAttribute("aria-current","location")
        else link.removeAttribute("aria-current")
    })
}
$("#find").oninput = search
$("#find").onkeydown = event => {
    if (event.key === "Enter") links.find(link => !link.hidden)?.click()
}
window.addEventListener("scroll",current)
current()
$("#print").onclick = () => window.print()
const modal = $("dialog")
$("#close").onclick = () => modal.close()
$("#zoom").onclick = () => {
    $("#zoom").textContent = $("article").classList.toggle("full") ? "Fit width" : "Actual size"
}
document.querySelectorAll("figure a").forEach(link => {
    link.onclick = event => {
        event.preventDefault()
        $("article img").src = link.href
        $("article img").alt = link.firstChild.alt
        $("article").classList.remove("full")
        $("#zoom").textContent = "Actual size"
        modal.showModal()
        $("article").scrollTo(0,0)
    }
})
document.querySelectorAll("pre").forEach(block => {
    const copy = document.createElement("button")
    copy.textContent = "Copy"
    copy.onclick = async () => {
        try {
            await navigator.clipboard.writeText(block.querySelector("code").textContent)
            copy.textContent = "Copied"
        } catch {
            window.getSelection().selectAllChildren(block.querySelector("code"))
            copy.textContent = "Press Ctrl+C"
        }
        setTimeout(() => copy.textContent = "Copy", 2200)
    }
    block.prepend(copy)
})
