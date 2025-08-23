<template>
  <div class="min-h-screen bg-gray-900 text-white p-8">
    <div class="max-w-6xl mx-auto">
      <h1 class="text-4xl font-bold text-center mb-2">🕸️ 知識グラフ</h1>
      <p class="text-gray-400 text-center mb-6">あなたの知識間の関係性を可視化</p>
      
      <div class="text-center mb-8 space-x-4">
        <NuxtLink to="/" class="bg-gray-600 hover:bg-gray-700 text-white px-6 py-2 rounded-lg transition-colors">
          🏠 ホームに戻る
        </NuxtLink>
        <button 
          @click="loadGraph" 
          :disabled="loading"
          class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg transition-colors disabled:opacity-50"
        >
          {{ loading ? '読み込み中...' : '🔄 グラフ再読み込み' }}
        </button>
        <button 
          @click="rebuildGraph" 
          :disabled="rebuilding"
          class="bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded-lg transition-colors disabled:opacity-50"
        >
          {{ rebuilding ? '構築中...' : '🔨 グラフ再構築' }}
        </button>
      </div>

      <!-- グラフ統計 -->
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div class="bg-gray-800 rounded-lg p-4 text-center">
          <div class="text-2xl font-bold text-blue-400">{{ graphData.totalNodes }}</div>
          <div class="text-sm text-gray-400">エンティティ</div>
        </div>
        <div class="bg-gray-800 rounded-lg p-4 text-center">
          <div class="text-2xl font-bold text-green-400">{{ graphData.totalEdges }}</div>
          <div class="text-sm text-gray-400">関係</div>
        </div>
        <div class="bg-gray-800 rounded-lg p-4 text-center">
          <div class="text-2xl font-bold text-purple-400">{{ Object.keys(graphData.documents || {}).length }}</div>
          <div class="text-sm text-gray-400">文書</div>
        </div>
        <div class="bg-gray-800 rounded-lg p-4 text-center">
          <div class="text-2xl font-bold text-yellow-400">{{ getUniqueEntityTypes().length }}</div>
          <div class="text-sm text-gray-400">エンティティ種別</div>
        </div>
      </div>

      <!-- グラフ可視化エリア -->
      <div class="bg-gray-800 rounded-lg p-6 mb-8">
        <h2 class="text-2xl font-semibold mb-4">知識グラフ可視化</h2>
        
        <!-- フィルター -->
        <div class="mb-4 flex flex-wrap gap-2">
          <select v-model="selectedEntityType" @change="filterGraph" class="bg-gray-700 text-white px-3 py-1 rounded">
            <option value="">全てのエンティティ</option>
            <option v-for="type in getUniqueEntityTypes()" :key="type" :value="type">{{ type }}</option>
          </select>
          <input 
            v-model="searchQuery" 
            @input="filterGraph"
            placeholder="エンティティを検索..." 
            class="bg-gray-700 text-white px-3 py-1 rounded flex-1 min-w-48"
          />
        </div>

        <!-- SVG グラフ -->
        <div class="relative bg-gray-900 rounded-lg" style="height: 600px;">
          <svg
            ref="svgRef"
            width="100%"
            height="100%"
            class="border border-gray-700 rounded-lg"
          >
            <!-- エッジ（関係線） -->
            <g class="edges">
              <line
                v-for="edge in filteredEdges"
                :key="`${edge.source}-${edge.target}`"
                :x1="getNodePosition(edge.source).x"
                :y1="getNodePosition(edge.source).y"
                :x2="getNodePosition(edge.target).x"
                :y2="getNodePosition(edge.target).y"
                stroke="#4B5563"
                stroke-width="2"
                class="transition-all duration-300 hover:stroke-blue-400"
              />
            </g>
            
            <!-- ノード（エンティティ） -->
            <g class="nodes">
              <g
                v-for="node in filteredNodes"
                :key="node.id"
                :transform="`translate(${getNodePosition(node.id).x}, ${getNodePosition(node.id).y})`"
                class="cursor-pointer"
                @click="selectNode(node)"
                @mouseenter="hoveredNode = node"
                @mouseleave="hoveredNode = null"
              >
                <circle
                  :r="getNodeSize(node)"
                  :fill="getNodeColor(node.type)"
                  :stroke="selectedNode?.id === node.id ? '#F59E0B' : '#374151'"
                  :stroke-width="selectedNode?.id === node.id ? 3 : 1"
                  class="transition-all duration-300"
                />
                <text
                  :y="4"
                  text-anchor="middle"
                  :font-size="Math.max(10, getNodeSize(node) / 3)"
                  fill="white"
                  class="pointer-events-none"
                >
                  {{ (node.name || '').length > 12 ? (node.name || '').substring(0, 12) + '...' : (node.name || '') }}
                </text>
              </g>
            </g>
          </svg>

          <!-- ツールチップ -->
          <div
            v-if="hoveredNode"
            class="absolute bg-gray-700 text-white p-2 rounded shadow-lg pointer-events-none z-10"
            :style="{ 
              left: (getNodePosition(hoveredNode.id).x + 20) + 'px', 
              top: (getNodePosition(hoveredNode.id).y - 10) + 'px' 
            }"
          >
            <div class="font-semibold">{{ hoveredNode.name }}</div>
            <div class="text-sm text-gray-300">種別: {{ hoveredNode.type }}</div>
            <div class="text-sm text-gray-300">重要度: {{ hoveredNode.importance }}/5</div>
            <div class="text-sm text-gray-300">文書数: {{ hoveredNode.documents?.length || 0 }}</div>
          </div>
        </div>
      </div>

      <!-- ノード詳細 -->
      <div v-if="selectedNode" class="bg-gray-800 rounded-lg p-6 mb-8">
        <h3 class="text-xl font-semibold mb-4">{{ selectedNode.name }} の詳細</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p><span class="font-semibold">種別:</span> {{ selectedNode.type }}</p>
            <p><span class="font-semibold">重要度:</span> {{ selectedNode.importance }}/5</p>
            <p><span class="font-semibold">出現文書数:</span> {{ selectedNode.documents?.length || 0 }}</p>
          </div>
          <div>
            <p class="font-semibold mb-2">関連文書:</p>
            <div class="space-y-1">
              <div 
                v-for="doc in selectedNode.documents" 
                :key="doc.fileId"
                class="text-sm bg-gray-700 px-2 py-1 rounded"
              >
                {{ doc.documentName }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- エンティティリスト -->
      <div class="bg-gray-800 rounded-lg p-6">
        <h3 class="text-xl font-semibold mb-4">エンティティ一覧</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div
            v-for="node in filteredNodes"
            :key="node.id"
            @click="selectNode(node)"
            class="bg-gray-700 p-3 rounded cursor-pointer hover:bg-gray-600 transition-colors"
            :class="{ 'ring-2 ring-yellow-400': selectedNode?.id === node.id }"
          >
            <div class="flex items-center space-x-2 mb-2">
              <div 
                class="w-3 h-3 rounded-full" 
                :style="{ backgroundColor: getNodeColor(node.type) }"
              ></div>
              <span class="font-semibold">{{ node.name }}</span>
            </div>
            <div class="text-sm text-gray-300">
              {{ node.type }} | 重要度: {{ node.importance }}/5
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'

const graphData = ref({
  nodes: [],
  edges: [],
  documents: {},
  totalNodes: 0,
  totalEdges: 0
})

const loading = ref(false)
const rebuilding = ref(false)
const selectedNode = ref(null)
const hoveredNode = ref(null)
const selectedEntityType = ref('')
const searchQuery = ref('')
const svgRef = ref(null)

// グラフ読み込み
const loadGraph = async () => {
  loading.value = true
  try {
    const config = useRuntimeConfig()
    const response = await fetch(`${config.public.apiBase}/api/knowledge/graph`)
    const data = await response.json()
    
    if (data.success) {
      graphData.value = data.graph
    }
  } catch (error) {
    console.error('Failed to load graph:', error)
  } finally {
    loading.value = false
  }
}

// グラフ再構築
const rebuildGraph = async () => {
  rebuilding.value = true
  try {
    const config = useRuntimeConfig()
    const response = await fetch(`${config.public.apiBase}/api/knowledge/graph/rebuild`, {
      method: 'POST'
    })
    const data = await response.json()
    
    if (data.success) {
      graphData.value = data.graph
    }
  } catch (error) {
    console.error('Failed to rebuild graph:', error)
  } finally {
    rebuilding.value = false
  }
}

// ユニークなエンティティ種別を取得
const getUniqueEntityTypes = () => {
  const types = new Set()
  graphData.value.nodes.forEach(node => {
    if (node.type) types.add(node.type)
  })
  return Array.from(types)
}

// フィルタリングされたノード
const filteredNodes = computed(() => {
  let nodes = graphData.value.nodes || []
  
  if (selectedEntityType.value) {
    nodes = nodes.filter(node => node.type === selectedEntityType.value)
  }
  
  if (searchQuery.value) {
    nodes = nodes.filter(node => 
      (node.name || '').toLowerCase().includes(searchQuery.value.toLowerCase())
    )
  }
  
  return nodes
})

// フィルタリングされたエッジ
const filteredEdges = computed(() => {
  const nodeIds = new Set(filteredNodes.value.map(node => node.id))
  return (graphData.value.edges || []).filter(edge => 
    nodeIds.has(edge.source) && nodeIds.has(edge.target)
  )
})

// ノード位置計算
const getNodePosition = (nodeId) => {
  const svgElement = svgRef.value
  if (!svgElement) return { x: 0, y: 0 }
  
  const rect = svgElement.getBoundingClientRect()
  const width = rect.width
  const height = rect.height
  
  // 簡単な円形レイアウト
  const nodeIndex = filteredNodes.value.findIndex(node => node.id === nodeId)
  const totalNodes = filteredNodes.value.length
  
  if (totalNodes === 0) return { x: width / 2, y: height / 2 }
  if (totalNodes === 1) return { x: width / 2, y: height / 2 }
  
  const centerX = width / 2
  const centerY = height / 2
  const radius = Math.min(width, height) * 0.3
  
  const angle = (nodeIndex / totalNodes) * 2 * Math.PI
  
  return {
    x: centerX + radius * Math.cos(angle),
    y: centerY + radius * Math.sin(angle)
  }
}

// ノードサイズ計算
const getNodeSize = (node) => {
  const base = 20
  const importance = node.importance || 1
  const documentCount = node.documents?.length || 1
  return Math.max(base, base + importance * 3 + documentCount * 2)
}

// ノード色計算
const getNodeColor = (type) => {
  const colors = {
    'person': '#EF4444',      // 赤
    'organization': '#3B82F6', // 青
    'location': '#10B981',     // 緑
    'technology': '#F59E0B',   // 黄
    'concept': '#8B5CF6',      // 紫
    'date': '#F97316',         // オレンジ
    'number': '#06B6D4',       // シアン
    'event': '#EC4899'         // ピンク
  }
  return colors[type] || '#6B7280' // デフォルトグレー
}

// ノード選択
const selectNode = (node) => {
  selectedNode.value = selectedNode.value?.id === node.id ? null : node
}

// 文書名取得
const getDocumentName = (docId) => {
  const doc = graphData.value.documents?.[docId]
  return doc?.originalName || `文書-${docId.substring(0, 8)}`
}

// フィルター実行
const filterGraph = () => {
  // リアクティブプロパティが自動的に更新される
}

// 初期化
onMounted(() => {
  loadGraph()
})
</script>