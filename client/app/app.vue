<template>
  <div class="min-h-screen bg-gray-900">
    <div class="container mx-auto px-4 py-8">
      <h1 class="text-4xl font-bold text-center mb-8 text-white">
        🤖 コード生成エージェント
      </h1>
      
      <div class="max-w-4xl mx-auto bg-gray-800 rounded-lg shadow-lg p-6 border border-gray-700">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <div>
            <label class="block text-sm font-medium text-gray-300 mb-2">
              プログラミング言語
            </label>
            <select 
              v-model="selectedLanguage" 
              class="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-400 focus:border-blue-400 text-white"
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
              <option value="typescript">TypeScript</option>
              <option value="java">Java</option>
              <option value="go">Go</option>
              <option value="html">HTML</option>
              <option value="css">CSS</option>
              <option value="sql">SQL</option>
            </select>
          </div>
          
          <div>
            <label class="block text-sm font-medium text-gray-300 mb-2">
              AIモデル
            </label>
            <select 
              v-model="selectedModel" 
              class="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-400 focus:border-blue-400 text-white"
            >
              <optgroup label="Google Gemini">
                <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
                <option value="gemini-2.0-flash-exp">Gemini 2.0 Flash (Exp)</option>
                <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
                <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
              </optgroup>
              <optgroup label="Azure OpenAI">
                <option value="azure-openai">GPT-4</option>
              </optgroup>
            </select>
          </div>
        </div>

        <div class="mb-6">
          <label class="block text-sm font-medium text-gray-300 mb-2">
            どんなコードを生成しますか？
          </label>
          <textarea
            v-model="prompt"
            placeholder="例: フィボナッチ数列を計算する関数を作成して"
            class="w-full h-32 p-3 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-400 focus:border-blue-400 text-white placeholder-gray-400"
          ></textarea>
        </div>

        <button
          @click="generateCode"
          :disabled="isLoading || !prompt.trim()"
          class="w-full bg-blue-600 text-white py-3 px-6 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg"
        >
          <span v-if="isLoading">🔄 生成中...</span>
          <span v-else>✨ コードを生成</span>
        </button>

        <div v-if="result" class="mt-8">
          <h3 class="text-xl font-semibold mb-4 text-white">生成されたコード:</h3>
          
          <div class="bg-gray-950 rounded-lg p-4 mb-4 border border-gray-700">
            <pre><code 
              :class="`language-${selectedLanguage}`"
              class="text-green-400"
              v-html="highlightedCode"
            ></code></pre>
          </div>

          <div v-if="result.explanation" class="bg-blue-900/30 p-4 rounded-lg border border-blue-800">
            <h4 class="font-semibold text-blue-300 mb-2">説明:</h4>
            <p class="text-blue-200">{{ result.explanation }}</p>
          </div>
        </div>

        <div v-if="error" class="mt-4 bg-red-900/30 border border-red-800 rounded-lg p-4">
          <p class="text-red-300">エラー: {{ error }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
const selectedLanguage = ref('javascript')
const selectedModel = ref('gemini-1.5-flash')
const prompt = ref('')
const result = ref(null)
const error = ref(null)
const isLoading = ref(false)
const config = useRuntimeConfig()

const highlightedCode = computed(() => {
  if (!result.value?.code) return ''
  
  // Escape HTML first to prevent issues
  let code = result.value.code.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  
  // Simple syntax highlighting
  if (selectedLanguage.value === 'javascript' || selectedLanguage.value === 'typescript') {
    code = code.replace(/(function|const|let|var|if|else|for|while|return|class|import|export)/g, '<span style="color: #569cd6;">$1</span>')
    code = code.replace(/('.*?'|".*?")/g, '<span style="color: #ce9178;">$1</span>')
    code = code.replace(/(\/\/.*$)/gm, '<span style="color: #6a9955;">$1</span>')
  } else if (selectedLanguage.value === 'html') {
    code = code.replace(/(&lt;\/?[^&gt;]+&gt;)/g, '<span style="color: #569cd6;">$1</span>')
    code = code.replace(/(=&quot;[^&quot;]*&quot;)/g, '<span style="color: #ce9178;">$1</span>')
    code = code.replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span style="color: #6a9955;">$1</span>')
  } else if (selectedLanguage.value === 'css') {
    code = code.replace(/([a-zA-Z-]+)\s*:/g, '<span style="color: #569cd6;">$1</span>:')
    code = code.replace(/(&quot;[^&quot;]*&quot;|'[^']*')/g, '<span style="color: #ce9178;">$1</span>')
    code = code.replace(/(\/\*[\s\S]*?\*\/)/g, '<span style="color: #6a9955;">$1</span>')
  } else if (selectedLanguage.value === 'python') {
    code = code.replace(/(def|class|import|from|if|else|elif|for|while|try|except|return)/g, '<span style="color: #569cd6;">$1</span>')
    code = code.replace(/('.*?'|".*?")/g, '<span style="color: #ce9178;">$1</span>')
    code = code.replace(/(#.*$)/gm, '<span style="color: #6a9955;">$1</span>')
  } else if (selectedLanguage.value === 'sql') {
    code = code.replace(/(SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|CREATE|TABLE|DATABASE)/gi, '<span style="color: #569cd6;">$1</span>')
    code = code.replace(/('.*?'|".*?")/g, '<span style="color: #ce9178;">$1</span>')
    code = code.replace(/(--.*$)/gm, '<span style="color: #6a9955;">$1</span>')
  }
  
  return code
})

const generateCode = async () => {
  if (!prompt.value.trim()) return
  
  isLoading.value = true
  error.value = null
  result.value = null
  
  try {
    const response = await $fetch(`${config.public.apiBase}/api/generate-code`, {
      method: 'POST',
      body: {
        prompt: prompt.value,
        language: selectedLanguage.value,
        model: selectedModel.value
      }
    })
    
    if (response.success) {
      result.value = response
    } else {
      error.value = response.error || 'コードの生成に失敗しました'
    }
    
  } catch (err) {
    error.value = err.data?.error || 'ネットワークエラーが発生しました'
  } finally {
    isLoading.value = false
  }
}
</script>
