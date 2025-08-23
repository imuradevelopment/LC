const { ChatOpenAI } = require('@langchain/openai');
const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const fs = require('fs').promises;
const path = require('path');

class KnowledgeGraphAgent {
  constructor() {
    this.storageDir = path.join(__dirname, '../../storage/knowledge-graph');
    this.ensureStorageDir();
  }

  async ensureStorageDir() {
    try {
      await fs.access(this.storageDir);
    } catch {
      await fs.mkdir(this.storageDir, { recursive: true });
    }
  }

  createAzureOpenAIModel() {
    if (!process.env.AZURE_OPENAI_API_KEY) {
      throw new Error('Azure OpenAI API key not found');
    }

    return new ChatOpenAI({
      azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
      azureOpenAIApiInstanceName: process.env.AZURE_OPENAI_RESOURCE,
      azureOpenAIApiDeploymentName: process.env.AZURE_OPENAI_DEPLOY,
      azureOpenAIApiVersion: process.env.AZURE_OPENAI_PREVIEW_VERSION,
      temperature: 0.1,
    });
  }

  createGeminiModel() {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('Gemini API key not found');
    }

    return new ChatGoogleGenerativeAI({
      modelName: 'gemini-1.5-flash',
      temperature: 0.1,
      apiKey: process.env.GEMINI_API_KEY,
    });
  }

  async extractEntities(documentContent, originalName, fileId) {
    try {
      // Geminiモデルを使用してエンティティ抽出
      const model = this.createGeminiModel();
      
      const prompt = `以下の文書から重要なエンティティ（人名、組織名、場所、概念、技術用語など）を抽出し、JSON形式で返してください。

文書タイトル: ${originalName}
文書内容:
${documentContent.slice(0, 3000)}

以下の形式で回答してください：
{
  "entities": [
    {
      "name": "エンティティ名",
      "type": "PERSON|ORGANIZATION|LOCATION|CONCEPT|TECHNOLOGY|OTHER",
      "description": "簡潔な説明",
      "importance": 1-10の重要度スコア,
      "mentions": [文書内でのメンション箇所（最大3個）]
    }
  ],
  "keyTopics": ["主要トピック1", "主要トピック2", ...],
  "documentSummary": "文書の1-2文での要約"
}

重要：必ず有効なJSONのみを返してください。`;

      const response = await model.invoke(prompt);
      const content = response.content;
      
      let extractedData;
      try {
        extractedData = JSON.parse(content);
      } catch (parseError) {
        // JSONパースに失敗した場合、正規表現で抽出を試みる
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          extractedData = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('Failed to parse JSON response');
        }
      }

      // エンティティデータに文書情報を追加
      const enhancedData = {
        ...extractedData,
        fileId,
        originalName,
        extractedAt: new Date().toISOString(),
        documentLength: documentContent.length
      };

      // 知識グラフファイルに保存
      await this.saveEntityData(fileId, enhancedData);

      return {
        success: true,
        entities: enhancedData.entities || [],
        keyTopics: enhancedData.keyTopics || [],
        documentSummary: enhancedData.documentSummary,
        totalEntities: enhancedData.entities?.length || 0
      };

    } catch (error) {
      console.error('Entity extraction error:', error);
      return {
        success: false,
        error: error.message,
        entities: [],
        keyTopics: [],
        totalEntities: 0
      };
    }
  }

  async saveEntityData(fileId, entityData) {
    const filePath = path.join(this.storageDir, `${fileId}_entities.json`);
    await fs.writeFile(filePath, JSON.stringify(entityData, null, 2));
  }

  async loadEntityData(fileId) {
    try {
      const filePath = path.join(this.storageDir, `${fileId}_entities.json`);
      const data = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(data);
    } catch (error) {
      return null;
    }
  }

  async findRelationships(entities, documentContent) {
    try {
      const model = this.createGeminiModel();
      
      const entityNames = entities.map(e => e.name).slice(0, 10); // 最初の10個のエンティティのみ
      
      const prompt = `以下のエンティティ間の関係性を分析し、JSON形式で返してください。

エンティティリスト:
${entityNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

文書内容（参考）:
${documentContent.slice(0, 2000)}

以下の形式で関係性を返してください：
{
  "relationships": [
    {
      "source": "エンティティ1",
      "target": "エンティティ2", 
      "type": "RELATED_TO|PART_OF|WORKS_AT|LOCATED_IN|USES|CREATES|OTHER",
      "description": "関係の説明",
      "strength": 1-10の関係の強さ,
      "evidence": "文書内の根拠となる文章"
    }
  ]
}

重要：必ず有効なJSONのみを返してください。`;

      const response = await model.invoke(prompt);
      const content = response.content;
      
      let relationshipData;
      try {
        relationshipData = JSON.parse(content);
      } catch (parseError) {
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          relationshipData = JSON.parse(jsonMatch[0]);
        } else {
          return { relationships: [] };
        }
      }

      return relationshipData;

    } catch (error) {
      console.error('Relationship extraction error:', error);
      return { relationships: [] };
    }
  }

  async buildKnowledgeGraph(fileIds) {
    try {
      const allEntities = [];
      const allRelationships = [];
      const documentMap = new Map();

      // 各文書からエンティティを収集
      for (const fileId of fileIds) {
        const entityData = await this.loadEntityData(fileId);
        if (entityData) {
          documentMap.set(fileId, {
            name: entityData.originalName,
            summary: entityData.documentSummary,
            keyTopics: entityData.keyTopics
          });

          // エンティティに文書IDを追加
          entityData.entities?.forEach(entity => {
            allEntities.push({
              ...entity,
              sourceDocument: fileId,
              documentName: entityData.originalName
            });
          });
        }
      }

      // エンティティ間の関係性を分析（同じ名前のエンティティをマージ）
      const entityGroups = this.groupEntitiesByName(allEntities);
      
      // 文書間の関係性も分析
      const crossDocRelationships = await this.findCrossDocumentRelationships(entityGroups, documentMap);
      
      allRelationships.push(...crossDocRelationships);

      const knowledgeGraph = {
        nodes: Object.values(entityGroups),
        edges: allRelationships,
        documents: Object.fromEntries(documentMap),
        createdAt: new Date().toISOString(),
        totalNodes: Object.keys(entityGroups).length,
        totalEdges: allRelationships.length
      };

      // グラフを保存
      await this.saveKnowledgeGraph(knowledgeGraph);

      return {
        success: true,
        graph: knowledgeGraph,
        stats: {
          totalDocuments: fileIds.length,
          totalEntities: Object.keys(entityGroups).length,
          totalRelationships: allRelationships.length
        }
      };

    } catch (error) {
      console.error('Knowledge graph building error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  groupEntitiesByName(entities) {
    const groups = {};
    
    entities.forEach(entity => {
      const key = entity.name.toLowerCase();
      if (!groups[key]) {
        groups[key] = {
          id: key,
          name: entity.name,
          type: entity.type,
          description: entity.description,
          importance: entity.importance,
          documents: [],
          totalMentions: 0
        };
      }
      
      groups[key].documents.push({
        fileId: entity.sourceDocument,
        documentName: entity.documentName,
        mentions: entity.mentions || []
      });
      groups[key].totalMentions += entity.mentions?.length || 1;
      
      // 重要度は最大値を採用
      if (entity.importance > groups[key].importance) {
        groups[key].importance = entity.importance;
        groups[key].description = entity.description;
      }
    });
    
    return groups;
  }

  async findCrossDocumentRelationships(entityGroups, documentMap) {
    const relationships = [];
    const entityList = Object.values(entityGroups);
    
    // 同じタイプのエンティティや関連性の高いエンティティ間の関係を推定
    for (let i = 0; i < entityList.length; i++) {
      for (let j = i + 1; j < entityList.length; j++) {
        const entity1 = entityList[i];
        const entity2 = entityList[j];
        
        // 共通の文書に出現するエンティティは関連性が高い
        const commonDocs = entity1.documents.filter(doc1 => 
          entity2.documents.some(doc2 => doc1.fileId === doc2.fileId)
        );
        
        if (commonDocs.length > 0) {
          relationships.push({
            source: entity1.name,
            target: entity2.name,
            type: 'CO_OCCURS',
            description: `${commonDocs.length}個の文書で共起`,
            strength: Math.min(commonDocs.length * 2, 10),
            evidence: `共通文書: ${commonDocs.map(doc => doc.documentName).join(', ')}`
          });
        }
        
        // 同じタイプのエンティティは関連性を持つ可能性が高い
        if (entity1.type === entity2.type && entity1.type !== 'OTHER') {
          relationships.push({
            source: entity1.name,
            target: entity2.name,
            type: 'SAME_TYPE',
            description: `同じタイプ: ${entity1.type}`,
            strength: 3,
            evidence: `両方とも${entity1.type}に分類される`
          });
        }
      }
    }
    
    return relationships;
  }

  async saveKnowledgeGraph(graph) {
    const filePath = path.join(this.storageDir, 'knowledge_graph.json');
    await fs.writeFile(filePath, JSON.stringify(graph, null, 2));
  }

  async loadKnowledgeGraph() {
    try {
      const filePath = path.join(this.storageDir, 'knowledge_graph.json');
      const data = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(data);
    } catch (error) {
      return null;
    }
  }

  async searchEntities(query) {
    try {
      const graph = await this.loadKnowledgeGraph();
      if (!graph) return { entities: [], relationships: [] };
      
      const searchTerm = query.toLowerCase();
      const matchedEntities = graph.nodes.filter(entity =>
        entity.name.toLowerCase().includes(searchTerm) ||
        entity.description.toLowerCase().includes(searchTerm) ||
        entity.type.toLowerCase().includes(searchTerm)
      );
      
      // 関連する関係性も取得
      const entityNames = matchedEntities.map(e => e.name);
      const relatedRelationships = graph.edges.filter(edge =>
        entityNames.includes(edge.source) || entityNames.includes(edge.target)
      );
      
      return {
        entities: matchedEntities,
        relationships: relatedRelationships,
        totalFound: matchedEntities.length
      };
      
    } catch (error) {
      console.error('Entity search error:', error);
      return { entities: [], relationships: [], error: error.message };
    }
  }
}

module.exports = KnowledgeGraphAgent;