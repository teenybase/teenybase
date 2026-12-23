import Layout from './Layout.vue'
import CopyButton from './CopyButton.vue'
import AgentPrompt from './AgentPrompt.vue'
import 'vitepress/dist/client/theme-default/styles/vars.css'
import 'vitepress/dist/client/theme-default/styles/components/vp-code.css'
import 'vitepress/dist/client/theme-default/styles/components/vp-code-group.css'
import './styles/vars.css'
import './styles/base.css'

export default {
  Layout,
  enhanceApp({ app }) {
    app.component('CopyButton', CopyButton)
    app.component('AgentPrompt', AgentPrompt)
  },
}
