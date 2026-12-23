import home from "./src/index.html"
import jira from "./src/jira.html"

const server = Bun.serve({
  routes: {
    "/": home,
    "/jira.html": jira
  }
})

console.log(server.url.href)
