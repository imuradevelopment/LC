<template>
  <div class="min-h-screen bg-gray-900">
    <div class="container mx-auto px-4 py-6">
      <!-- Header -->
      <div class="text-center mb-8">
        <h1 class="text-4xl font-bold text-white mb-2">
          🧠 KnowledgeOrganizer
        </h1>
        <p class="text-gray-400 text-lg">あなたの知識を自動整理・統合するAIアシスタント</p>
        
        <!-- Navigation -->
        <div class="flex justify-center mt-4">
          <NuxtLink 
            to="/graph" 
            class="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg transition-colors inline-flex items-center"
          >
            🕸️ 知識グラフを表示
          </NuxtLink>
        </div>
      </div>

      <!-- Main Content -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Upload & Search Area -->
        <div class="lg:col-span-2 space-y-6">
          <!-- File Upload Section -->
          <div class="bg-gray-800 rounded-lg shadow-lg border border-gray-700 p-6">
            <h3 class="text-xl font-semibold text-white mb-4 flex items-center">
              📤 ドキュメントアップロード
            </h3>
            
            <div class="mb-4">
              <div 
                @drop="handleDrop"
                @dragover.prevent
                @dragenter.prevent
                class="border-2 border-dashed border-gray-600 rounded-lg p-8 text-center transition-colors"
                :class="isDragging ? 'border-blue-500 bg-blue-500/10' : 'hover:border-gray-500'"
              >
                <div class="text-gray-400 mb-4">
                  <svg class="w-16 h-16 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                  </svg>
                  <p class="text-lg font-medium">ファイルをドラッグ&ドロップ</p>
                  <p class="text-sm">または</p>
                </div>
                
                <input 
                  ref="fileInput" 
                  type="file" 
                  multiple
                  accept=".pdf,.txt,.docx,.md"
                  @change="handleFileSelect"
                  class="hidden"
                >
                
                <button 
                  @click="$refs.fileInput.click()"
                  class="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  ファイルを選択
                </button>
                
                <p class="text-xs text-gray-500 mt-2">
                  対応形式: PDF, TXT, DOCX, MD (最大50MB, 5ファイルまで)
                </p>
              </div>
            </div>

            <!-- Selected Files -->
            <div v-if="selectedFiles.length > 0" class="mb-4">
              <h4 class="text-white font-medium mb-2">選択されたファイル:</h4>
              <div class="space-y-2">
                <div 
                  v-for="(file, index) in selectedFiles" 
                  :key="index"
                  class="flex items-center justify-between bg-gray-700 p-3 rounded"
                >
                  <div class="flex items-center">
                    <span class="text-2xl mr-3">📄</span>
                    <div>
                      <p class="text-white text-sm">{{ file.name }}</p>
                      <p class="text-gray-400 text-xs">{{ formatFileSize(file.size) }}</p>
                    </div>
                  </div>
                  <button 
                    @click="removeFile(index)"
                    class="text-red-400 hover:text-red-300 p-1"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <!-- Upload Button -->
            <button 
              @click="uploadFiles"
              :disabled="selectedFiles.length === 0 || isUploading"
              class="w-full bg-green-600 text-white py-3 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <span v-if="isUploading">🔄 処理中...</span>
              <span v-else>🚀 アップロード & 分析開始</span>
            </button>
          </div>

          <!-- Search Section -->
          <div class="bg-gray-800 rounded-lg shadow-lg border border-gray-700 p-6">
            <h3 class="text-xl font-semibold text-white mb-4 flex items-center">
              🔍 知識検索
            </h3>
            
            <div class="flex space-x-2 mb-4">
              <input
                v-model="searchQuery"
                @keydown.enter="performSearch"
                placeholder="質問や検索したいキーワードを入力..."
                class="flex-1 bg-gray-700 text-white p-3 rounded-lg border border-gray-600 focus:ring-2 focus:ring-blue-400 focus:border-blue-400"
              >
              <button
                @click="performSearch"
                :disabled="!searchQuery.trim() || isSearching"
                class="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <span v-if="isSearching">🔄</span>
                <span v-else>検索</span>
              </button>
            </div>

            <!-- Search Results -->
            <div v-if="searchResults" class="mt-6">
              <div class="flex items-center justify-between mb-4">
                <h4 class="text-white font-medium">
                  検索結果: {{ searchResults.resultsCount || 0 }}件
                </h4>
                <span class="text-gray-400 text-sm">
                  クエリ: "{{ searchResults.query }}"
                </span>
              </div>

              <!-- AI Analysis -->
              <div v-if="searchResults.aiAnalysis" class="bg-blue-900/30 p-4 rounded-lg border border-blue-800 mb-4">
                <h5 class="text-blue-300 font-semibold mb-2">🤖 AI分析結果:</h5>
                <div class="text-blue-200 text-sm" v-html="formatMessage(searchResults.aiAnalysis)"></div>
              </div>

              <!-- Results List -->
              <div v-if="searchResults.results && searchResults.results.length > 0" class="space-y-4">
                <div 
                  v-for="(result, index) in searchResults.results.slice(0, 5)" 
                  :key="index"
                  class="bg-gray-700 p-4 rounded-lg border border-gray-600"
                >
                  <div class="flex items-start justify-between mb-2">
                    <h5 class="text-white font-medium flex items-center">
                      <span class="text-2xl mr-2">📄</span>
                      {{ result.originalName }}
                    </h5>
                    <span class="text-xs text-gray-400">
                      関連度: {{ Math.round(result.relevanceScore || 0) }}
                    </span>
                  </div>
                  
                  <div class="text-gray-300 text-sm mb-2">
                    <span class="text-gray-400">種類:</span> {{ result.contentType }} | 
                    <span class="text-gray-400">文字数:</span> {{ result.wordCount }} | 
                    <span class="text-gray-400">更新:</span> {{ formatDate(result.uploadedAt) }}
                  </div>

                  <div v-if="result.keywords?.length > 0" class="mb-2">
                    <div class="flex flex-wrap gap-1">
                      <span 
                        v-for="keyword in result.keywords.slice(0, 5)" 
                        :key="keyword"
                        class="bg-gray-600 text-gray-300 px-2 py-1 rounded text-xs"
                      >
                        {{ keyword }}
                      </span>
                    </div>
                  </div>

                  <div v-if="result.matchedSnippets?.length > 0" class="bg-gray-800 p-3 rounded">
                    <p class="text-gray-400 text-xs mb-1">マッチした箇所:</p>
                    <div class="space-y-1">
                      <p 
                        v-for="snippet in result.matchedSnippets.slice(0, 2)" 
                        :key="snippet"
                        class="text-gray-300 text-sm"
                      >
                        "{{ snippet }}"
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <!-- No results message -->
              <div v-else class="text-gray-400 text-center py-4">
                検索結果が見つかりませんでした
              </div>
            </div>
          </div>
        </div>

        <!-- Sidebar: Document Library -->
        <div class="space-y-6">
          <!-- Statistics -->
          <div class="bg-gray-800 rounded-lg shadow-lg p-6 border border-gray-700">
            <h3 class="text-white text-lg font-semibold mb-4">📊 統計</h3>
            <div class="space-y-4">
              <div class="text-center">
                <div class="text-3xl font-bold text-blue-400">{{ documents.length }}</div>
                <div class="text-sm text-gray-400">総ドキュメント数</div>
              </div>
              <div class="grid grid-cols-2 gap-4 text-center">
                <div>
                  <div class="text-xl font-bold text-green-400">{{ getTotalWords() }}</div>
                  <div class="text-xs text-gray-400">総文字数</div>
                </div>
                <div>
                  <div class="text-xl font-bold text-purple-400">{{ getUniqueTypes() }}</div>
                  <div class="text-xs text-gray-400">ファイル種類</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Recent Documents -->
          <div class="bg-gray-800 rounded-lg shadow-lg p-6 border border-gray-700">
            <h3 class="text-white text-lg font-semibold mb-4">📚 最近のドキュメント</h3>
            <div class="space-y-3">
              <div 
                v-for="doc in documents.slice(0, 5)" 
                :key="doc.fileId"
                class="bg-gray-700 p-3 rounded cursor-pointer hover:bg-gray-600 transition-colors"
                @click="viewDocument(doc.fileId)"
              >
                <div class="flex items-start">
                  <span class="text-xl mr-2">📄</span>
                  <div class="flex-1 min-w-0">
                    <p class="text-white text-sm font-medium truncate">
                      {{ doc.originalName }}
                    </p>
                    <p class="text-gray-400 text-xs">
                      {{ formatDate(doc.uploadedAt) }}
                    </p>
                    <p class="text-gray-500 text-xs">
                      {{ doc.wordCount }}文字 · {{ doc.contentType }}
                    </p>
                  </div>
                </div>
              </div>
              
              <!-- Empty state -->
              <div v-if="documents.length === 0" class="text-gray-400 text-center py-4 text-sm">
                まだドキュメントがありません
              </div>
            </div>
            
            <button 
              @click="refreshDocuments"
              class="w-full mt-4 bg-gray-600 text-white py-2 rounded text-sm hover:bg-gray-500 transition-colors"
            >
              🔄 更新
            </button>
          </div>
        </div>
      </div>

      <!-- Upload Results Modal -->
      <div v-if="uploadResults" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div class="bg-gray-800 rounded-lg max-w-2xl w-full max-h-96 overflow-y-auto border border-gray-700">
          <div class="p-6">
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-xl font-semibold text-white">
                📊 アップロード結果
              </h3>
              <button 
                @click="uploadResults = null"
                class="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            
            <div class="mb-4">
              <p class="text-green-400">
                ✅ {{ uploadResults.processedCount || 0 }}/{{ uploadResults.totalCount || 0 }} ファイルを処理完了
              </p>
            </div>

            <div class="space-y-4">
              <div 
                v-for="result in uploadResults.results || []" 
                :key="result.filename"
                class="bg-gray-700 p-4 rounded border border-gray-600"
              >
                <div class="flex items-center mb-2">
                  <span :class="result.success ? 'text-green-400' : 'text-red-400'">
                    {{ result.success ? '✅' : '❌' }}
                  </span>
                  <span class="text-white font-medium ml-2">{{ result.filename }}</span>
                </div>
                
                <div v-if="result.success && result.aiAnalysis" class="text-sm text-gray-300">
                  <p><strong>AI分析:</strong></p>
                  <div class="bg-gray-800 p-2 rounded mt-1" v-html="formatMessage(result.aiAnalysis.response?.slice(0, 300) + '...')"></div>
                  <p class="text-xs text-gray-400 mt-1">
                    使用ツール: {{ (result.aiAnalysis.toolsUsed || []).join(', ') || 'なし' }}
                  </p>
                </div>

                <div v-if="result.entityExtraction" class="text-sm text-gray-300 mt-2">
                  <p><strong>エンティティ抽出:</strong></p>
                  <div class="bg-gray-800 p-2 rounded mt-1">
                    <span v-if="result.entityExtraction.processing" class="text-yellow-400">処理中...</span>
                    <span v-else-if="result.entityExtraction.success" class="text-green-400">
                      {{ result.entityExtraction.totalEntities }}個のエンティティを抽出
                    </span>
                    <span v-else class="text-red-400">エンティティ抽出に失敗</span>
                  </div>
                </div>
                
                <div v-if="!result.success" class="text-red-300 text-sm">
                  エラー: {{ result.error }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Error Display -->
      <div v-if="error" class="fixed bottom-4 right-4 bg-red-900 border border-red-700 text-red-200 p-4 rounded-lg max-w-sm z-50">
        <div class="flex items-center justify-between">
          <span>エラー: {{ error }}</span>
          <button @click="error = null" class="text-red-200 hover:text-white ml-2">×</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
const config = useRuntimeConfig()
const isDragging = ref(false)
const selectedFiles = ref([])
const isUploading = ref(false)
const uploadResults = ref(null)
const searchQuery = ref('')
const isSearching = ref(false)
const searchResults = ref(null)
const documents = ref([])
const error = ref(null)

// Initial data load
onMounted(() => {
  refreshDocuments()
})

// File handling
const handleDrop = (e) => {
  e.preventDefault()
  isDragging.value = false
  
  const files = Array.from(e.dataTransfer.files)
  addFiles(files)
}

const handleFileSelect = (e) => {
  const files = Array.from(e.target.files)
  addFiles(files)
}

const addFiles = (files) => {
  const allowedTypes = ['.pdf', '.txt', '.docx', '.md']
  const validFiles = files.filter(file => {
    const extension = '.' + file.name.split('.').pop().toLowerCase()
    return allowedTypes.includes(extension) && file.size <= 50 * 1024 * 1024
  })
  
  selectedFiles.value = [...selectedFiles.value, ...validFiles].slice(0, 5)
}

const removeFile = (index) => {
  selectedFiles.value.splice(index, 1)
}

const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}

const uploadFiles = async () => {
  if (selectedFiles.value.length === 0) return
  
  isUploading.value = true
  uploadResults.value = null
  error.value = null
  
  try {
    const formData = new FormData()
    selectedFiles.value.forEach(file => {
      formData.append('documents', file)
    })
    
    const response = await $fetch(`${config.public.apiBase}/api/knowledge/upload`, {
      method: 'POST',
      body: formData
    })
    
    uploadResults.value = response
    selectedFiles.value = []
    
    // Refresh document list
    await refreshDocuments()
    
  } catch (err) {
    error.value = err.data?.error || 'アップロードに失敗しました'
    console.error('Upload error:', err)
  } finally {
    isUploading.value = false
  }
}

// Search functionality
const performSearch = async () => {
  if (!searchQuery.value.trim() || isSearching.value) return
  
  isSearching.value = true
  searchResults.value = null
  error.value = null
  
  try {
    const response = await $fetch(`${config.public.apiBase}/api/knowledge/search`, {
      method: 'POST',
      body: {
        query: searchQuery.value.trim(),
        userId: 'web_user'
      }
    })
    
    searchResults.value = response
    
  } catch (err) {
    error.value = err.data?.error || '検索に失敗しました'
    console.error('Search error:', err)
  } finally {
    isSearching.value = false
  }
}

// Document management
const refreshDocuments = async () => {
  try {
    const response = await $fetch(`${config.public.apiBase}/api/knowledge/documents`)
    if (response.success) {
      documents.value = response.documents
    }
  } catch (err) {
    console.error('Error loading documents:', err)
  }
}

const viewDocument = async (fileId) => {
  try {
    const response = await $fetch(`${config.public.apiBase}/api/knowledge/documents/${fileId}`)
    if (response.success) {
      console.log('Document details:', response.document)
      // TODO: Implement document viewer modal
    }
  } catch (err) {
    error.value = 'ドキュメントの読み込みに失敗しました'
    console.error('Error loading document:', err)
  }
}

// Utility functions
const getTotalWords = () => {
  return documents.value.reduce((total, doc) => total + (doc.wordCount || 0), 0).toLocaleString()
}

const getUniqueTypes = () => {
  const types = [...new Set(documents.value.map(doc => doc.fileType))]
  return types.length
}

const formatDate = (dateString) => {
  if (!dateString) return '未設定'
  return new Date(dateString).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const formatMessage = (content) => {
  if (!content) return ''
  
  // Simple formatting for display
  content = content.replace(/\n/g, '<br>')
  content = content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
  content = content.replace(/\*(.*?)\*/g, '<em>$1</em>')
  
  return content
}
</script>