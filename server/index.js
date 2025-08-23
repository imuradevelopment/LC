const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env.local') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// KnowledgeOrganizer API エンドポイント
app.post('/api/knowledge/upload', async (req, res) => {
  try {
    const DataIngestAgent = require('./agents/knowledge/dataIngestAgent');
    const agent = new DataIngestAgent();
    
    // ファイルアップロード処理
    agent.getUploadMiddleware()(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ 
          error: 'File upload failed', 
          details: err.message 
        });
      }

      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ 
          error: 'No files uploaded' 
        });
      }

      try {
        const result = await agent.processUploadedFiles(req.files);
        res.json(result);
      } catch (processError) {
        console.error('File processing error:', processError);
        res.status(500).json({ 
          error: 'File processing failed',
          details: processError.message 
        });
      }
    });

  } catch (error) {
    console.error('Upload endpoint error:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      details: error.message 
    });
  }
});

// 文書一覧取得エンドポイント
app.get('/api/knowledge/documents', async (req, res) => {
  try {
    const DocumentProcessor = require('./tools/documentProcessor');
    const processor = new DocumentProcessor();
    
    const documents = await processor.listProcessedDocuments();
    
    res.json({
      success: true,
      count: documents.length,
      documents
    });
    
  } catch (error) {
    console.error('Error listing documents:', error);
    res.status(500).json({ 
      error: 'Failed to list documents',
      details: error.message 
    });
  }
});

// 知識検索エンドポイント
app.post('/api/knowledge/search', async (req, res) => {
  try {
    const { query, userId } = req.body;
    
    if (!query) {
      return res.status(400).json({ 
        error: 'Search query is required' 
      });
    }

    const DataIngestAgent = require('./agents/knowledge/dataIngestAgent');
    const agent = new DataIngestAgent();
    
    const result = await agent.searchKnowledge(query, userId || 'default');
    
    res.json(result);
    
  } catch (error) {
    console.error('Search endpoint error:', error);
    res.status(500).json({ 
      error: 'Search failed',
      details: error.message 
    });
  }
});

// 特定文書の詳細取得エンドポイント
app.get('/api/knowledge/documents/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;
    
    const DocumentProcessor = require('./tools/documentProcessor');
    const processor = new DocumentProcessor();
    
    const document = await processor.getProcessedDocument(fileId);
    
    if (!document) {
      return res.status(404).json({ 
        error: 'Document not found' 
      });
    }
    
    res.json({
      success: true,
      document
    });
    
  } catch (error) {
    console.error('Error getting document:', error);
    res.status(500).json({ 
      error: 'Failed to get document',
      details: error.message 
    });
  }
});

// 知識グラフ関連エンドポイント

// 知識グラフ全体取得
app.get('/api/knowledge/graph', async (req, res) => {
  try {
    const KnowledgeGraphAgent = require('./agents/knowledge/knowledgeGraphAgent');
    const agent = new KnowledgeGraphAgent();
    
    const graph = await agent.loadKnowledgeGraph();
    
    if (!graph) {
      return res.json({
        success: true,
        graph: {
          nodes: [],
          edges: [],
          documents: {},
          totalNodes: 0,
          totalEdges: 0
        },
        message: '知識グラフが見つかりません。文書をアップロードしてください。'
      });
    }
    
    res.json({
      success: true,
      graph
    });
    
  } catch (error) {
    console.error('Error loading knowledge graph:', error);
    res.status(500).json({ 
      error: 'Failed to load knowledge graph',
      details: error.message 
    });
  }
});

// 知識グラフ再構築
app.post('/api/knowledge/graph/rebuild', async (req, res) => {
  try {
    const DocumentProcessor = require('./tools/documentProcessor');
    const KnowledgeGraphAgent = require('./agents/knowledge/knowledgeGraphAgent');
    
    const processor = new DocumentProcessor();
    const agent = new KnowledgeGraphAgent();
    
    // 全ての処理済み文書を取得
    const documents = await processor.listProcessedDocuments();
    const fileIds = documents.map(doc => doc.fileId);
    
    if (fileIds.length === 0) {
      return res.json({
        success: false,
        error: 'No documents found to build knowledge graph'
      });
    }
    
    console.log(`Processing ${fileIds.length} documents for knowledge graph...`);
    
    // まず各文書のエンティティを抽出
    let totalEntitiesExtracted = 0;
    for (const fileId of fileIds) {
      const docData = await processor.getProcessedDocument(fileId);
      if (docData) {
        console.log(`Extracting entities for document: ${docData.metadata.originalName}`);
        
        const entityResult = await agent.extractEntities(
          docData.content.slice(0, 3000), // 処理時間を短縮
          docData.metadata.originalName,
          fileId
        );
        
        if (entityResult.success) {
          totalEntitiesExtracted += entityResult.totalEntities;
          console.log(`Extracted ${entityResult.totalEntities} entities from ${docData.metadata.originalName}`);
        }
      }
    }
    
    console.log(`Total entities extracted: ${totalEntitiesExtracted}`);
    
    // 知識グラフを再構築
    const result = await agent.buildKnowledgeGraph(fileIds);
    
    res.json(result);
    
  } catch (error) {
    console.error('Error rebuilding knowledge graph:', error);
    res.status(500).json({ 
      error: 'Failed to rebuild knowledge graph',
      details: error.message 
    });
  }
});

// エンティティ検索
app.post('/api/knowledge/entities/search', async (req, res) => {
  try {
    const { query } = req.body;
    
    if (!query) {
      return res.status(400).json({ 
        error: 'Search query is required' 
      });
    }
    
    const KnowledgeGraphAgent = require('./agents/knowledge/knowledgeGraphAgent');
    const agent = new KnowledgeGraphAgent();
    
    const result = await agent.searchEntities(query);
    
    res.json({
      success: true,
      query,
      ...result
    });
    
  } catch (error) {
    console.error('Error searching entities:', error);
    res.status(500).json({ 
      error: 'Failed to search entities',
      details: error.message 
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log('KnowledgeOrganizer endpoints:');
  console.log('- POST /api/knowledge/upload - ファイルアップロード');
  console.log('- GET  /api/knowledge/documents - 文書一覧');
  console.log('- POST /api/knowledge/search - 知識検索');
  console.log('- GET  /api/knowledge/documents/:id - 文書詳細');
});