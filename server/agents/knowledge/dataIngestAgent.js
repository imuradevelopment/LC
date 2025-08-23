const { ChatOpenAI } = require('@langchain/openai');
const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const { ChatPromptTemplate } = require('@langchain/core/prompts');
const { AgentExecutor, createOpenAIToolsAgent } = require('langchain/agents');
const { tool } = require('@langchain/core/tools');
const { z } = require('zod');
const DocumentProcessor = require('../../tools/documentProcessor');
const KnowledgeGraphAgent = require('./knowledgeGraphAgent');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;

class DataIngestAgent {
  constructor() {
    this.models = new Map();
    this.agents = new Map();
    this.documentProcessor = new DocumentProcessor();
    this.knowledgeGraphAgent = new KnowledgeGraphAgent();
    this.setupFileUpload();
  }

  setupFileUpload() {
    const uploadsDir = path.join(__dirname, '../../storage/documents');
    
    this.upload = multer({
      dest: uploadsDir,
      limits: {
        fileSize: 50 * 1024 * 1024, // 50MB
        files: 5
      },
      fileFilter: (req, file, cb) => {
        const allowedExtensions = ['.pdf', '.txt', '.docx', '.md'];
        const fileExtension = path.extname(file.originalname).toLowerCase();
        
        if (allowedExtensions.includes(fileExtension)) {
          cb(null, true);
        } else {
          cb(new Error(`不対応のファイル形式です: ${fileExtension}`));
        }
      }
    });
  }

  initializeModel(modelType = 'azure-openai') {
    if (this.models.has(modelType)) {
      return this.models.get(modelType);
    }

    let model;
    if (modelType === 'azure-openai' && process.env.AZURE_OPENAI_API_KEY) {
      model = new ChatOpenAI({
        azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
        azureOpenAIApiInstanceName: process.env.AZURE_OPENAI_RESOURCE,
        azureOpenAIApiDeploymentName: process.env.AZURE_OPENAI_DEPLOY,
        azureOpenAIApiVersion: process.env.AZURE_OPENAI_GA_VERSION,
        temperature: 0.2,
      });
    } else if (modelType.startsWith('gemini') && process.env.GEMINI_API_KEY) {
      model = new ChatGoogleGenerativeAI({
        apiKey: process.env.GEMINI_API_KEY,
        modelName: modelType,
        temperature: 0.2,
      });
    } else {
      throw new Error(`No API key found for ${modelType}`);
    }

    this.models.set(modelType, model);
    return model;
  }

  createIngestTools() {
    // ドキュメント処理ツール
    const documentAnalyzerTool = tool(
      async ({ content, filename, fileType }) => {
        try {
          // より詳細な分析をAIで実行
          const analysis = await this.analyzeDocumentWithAI(content, filename, fileType);
          return JSON.stringify({
            success: true,
            analysis
          });
        } catch (error) {
          return JSON.stringify({
            success: false,
            error: error.message
          });
        }
      },
      {
        name: 'document_analyzer',
        description: 'ドキュメントの内容を詳細に分析し、カテゴリ、重要度、関連トピックを特定します',
        schema: z.object({
          content: z.string().describe('ドキュメントの内容'),
          filename: z.string().describe('ファイル名'),
          fileType: z.string().describe('ファイル形式')
        })
      }
    );

    // キーワード・エンティティ抽出ツール
    const entityExtractorTool = tool(
      async ({ content, language }) => {
        try {
          const entities = await this.extractEntitiesWithAI(content, language);
          return JSON.stringify({
            success: true,
            entities
          });
        } catch (error) {
          return JSON.stringify({
            success: false,
            error: error.message
          });
        }
      },
      {
        name: 'entity_extractor',
        description: '文書から人名、組織名、場所、概念、技術用語などのエンティティを抽出します',
        schema: z.object({
          content: z.string().describe('分析する文書内容'),
          language: z.string().describe('文書の言語 (ja/en)')
        })
      }
    );

    // 要約・サマリー生成ツール
    const summarizerTool = tool(
      async ({ content, summaryType, maxLength }) => {
        try {
          const summary = await this.generateSummaryWithAI(content, summaryType, maxLength);
          return JSON.stringify({
            success: true,
            summary
          });
        } catch (error) {
          return JSON.stringify({
            success: false,
            error: error.message
          });
        }
      },
      {
        name: 'document_summarizer',
        description: '文書の要約を生成します。抽象的要約、箇条書き、キーポイント抽出など複数の形式に対応',
        schema: z.object({
          content: z.string().describe('要約する文書内容'),
          summaryType: z.string().describe('要約タイプ: abstract, bullet_points, key_points, executive'),
          maxLength: z.number().optional().describe('最大文字数（デフォルト500文字）')
        })
      }
    );

    return [documentAnalyzerTool, entityExtractorTool, summarizerTool];
  }

  async analyzeDocumentWithAI(content, filename, fileType) {
    const model = this.initializeModel();
    
    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたはドキュメント分析の専門家です。提供された文書を詳細に分析し、以下の情報をJSON形式で返してください：

1. category: 文書のカテゴリ（meeting_notes, research, project_document, tutorial, report, reference, personal_note, legal_document, technical_spec, business_plan など）
2. importance: 重要度レベル（1-5、5が最高）
3. topics: 主なトピック・テーマのリスト（最大10個）
4. actionItems: アクションアイテムがあれば抽出（会議録など）
5. keyPeople: 文書に登場する重要な人物・組織
6. tags: 関連タグ（最大15個）
7. confidentiality: 機密性レベル（public, internal, confidential, restricted）
8. relatedFields: 関連分野（technology, business, academic, personal, legal など）

文書内容の言語に関係なく、分析結果は日本語で返してください。`],
      ['human', `ファイル名: {filename}
ファイル形式: {fileType}
内容: {content}`]
    ]);

    const chain = prompt.pipe(model);
    const result = await chain.invoke({
      filename,
      fileType,
      content: content.slice(0, 4000) // トークン制限を考慮
    });

    try {
      // AIの応答からJSONを抽出
      const jsonMatch = result.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      } else {
        // JSONフォーマットでない場合のフォールバック
        return {
          category: 'general_document',
          importance: 3,
          topics: [filename.replace(/\.[^/.]+$/, '')],
          actionItems: [],
          keyPeople: [],
          tags: ['imported'],
          confidentiality: 'internal',
          relatedFields: ['general']
        };
      }
    } catch (error) {
      console.error('Failed to parse AI analysis:', error);
      return {
        category: 'general_document',
        importance: 3,
        topics: [filename.replace(/\.[^/.]+$/, '')],
        actionItems: [],
        keyPeople: [],
        tags: ['imported'],
        confidentiality: 'internal',
        relatedFields: ['general']
      };
    }
  }

  async extractEntitiesWithAI(content, language = 'ja') {
    const model = this.initializeModel();
    
    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたは固有表現抽出の専門家です。提供されたテキストから以下のエンティティを抽出し、JSON形式で返してください：

{
  "people": ["人名のリスト"],
  "organizations": ["組織・企業名のリスト"],
  "locations": ["場所・地名のリスト"],
  "technologies": ["技術・ツール・製品名のリスト"],
  "concepts": ["重要な概念・アイデアのリスト"],
  "dates": ["重要な日付のリスト"],
  "numbers": ["重要な数値・統計のリスト"],
  "events": ["イベント・出来事のリスト"]
}

正確で関連性の高いエンティティのみを抽出してください。`],
      ['human', `言語: ${language}
テキスト: {content}`]
    ]);

    const chain = prompt.pipe(model);
    const result = await chain.invoke({
      content: content.slice(0, 3000)
    });

    try {
      const jsonMatch = result.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      console.error('Failed to parse entity extraction:', error);
    }

    return {
      people: [],
      organizations: [],
      locations: [],
      technologies: [],
      concepts: [],
      dates: [],
      numbers: [],
      events: []
    };
  }

  async generateSummaryWithAI(content, summaryType = 'abstract', maxLength = 500) {
    const model = this.initializeModel();
    
    const summaryInstructions = {
      abstract: '文書の内容を簡潔に要約した抽象的な要約',
      bullet_points: '主要なポイントを箇条書きで整理した要約',
      key_points: 'キーポイントを重要度順に並べた要約',
      executive: '経営陣向けの要点を絞った要約'
    };

    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたは優秀な要約作成者です。提供された文書の${summaryInstructions[summaryType] || summaryInstructions.abstract}を作成してください。

要件：
- 最大${maxLength}文字以内
- 重要な情報を漏らさない
- 読みやすく構造化された形式
- 原文の言語に関係なく日本語で作成

${summaryType === 'bullet_points' ? '箇条書き形式（• で始める）で作成してください。' : ''}
${summaryType === 'executive' ? 'ビジネス的な観点から重要な要点のみに集中してください。' : ''}`],
      ['human', '以下の文書を要約してください：\n\n{content}']
    ]);

    const chain = prompt.pipe(model);
    const result = await chain.invoke({
      content: content.slice(0, 6000) // より長いコンテンツに対応
    });

    return result.content.slice(0, maxLength);
  }

  async initializeAgent(modelType = 'azure-openai') {
    const model = this.initializeModel(modelType);
    const tools = this.createIngestTools();
    
    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたはKnowledgeOrganizerの知識取り込み専門エージェントです。

役割：
1. アップロードされたドキュメントの詳細分析
2. 内容の構造化と分類
3. 重要な情報の抽出
4. 他の文書との関連性の特定

利用可能なツール：
- document_analyzer: 文書の詳細分析とカテゴリ分類
- entity_extractor: 固有表現・エンティティの抽出
- document_summarizer: 多様な形式での要約生成

常に以下の手順で処理してください：
1. 文書の基本分析を実行
2. エンティティを抽出
3. 適切な形式で要約を生成
4. 結果を構造化して返す

すべて日本語で応答し、ユーザーが理解しやすい形で情報を提示してください。`],
      ['human', '{input}'],
      ['placeholder', '{agent_scratchpad}']
    ]);

    const agent = await createOpenAIToolsAgent({
      llm: model,
      tools,
      prompt
    });

    return new AgentExecutor({
      agent,
      tools,
      verbose: true,
      maxIterations: 5,
      returnIntermediateSteps: true
    });
  }

  async processUploadedFiles(files) {
    const results = [];
    
    for (const file of files) {
      try {
        console.log(`Processing file: ${file.originalname}`);
        
        // 基本的なドキュメント処理
        const basicResult = await this.documentProcessor.processDocument(
          file.path, 
          file.originalname
        );
        
        if (!basicResult.success) {
          results.push({
            filename: file.originalname,
            success: false,
            error: basicResult.error
          });
          continue;
        }

        // AI エージェントによる高度な分析
        const agent = await this.initializeAgent();
        
        const fullDoc = await this.documentProcessor.getProcessedDocument(basicResult.fileId);
        const content = fullDoc.content.slice(0, 8000); // トークン制限対応

        const enhancedInput = `新しいドキュメントが追加されました：

ファイル名: ${file.originalname}
基本分析結果:
- 文字数: ${basicResult.wordCount}
- 種類: ${basicResult.metadata.contentType}
- 言語: ${basicResult.metadata.language}

このドキュメントを詳細に分析してください：
${content}`;

        const agentResult = await agent.invoke({ input: enhancedInput });

        // エンティティ抽出と知識グラフ構築（非同期で実行、ファイルアップロード処理をブロックしない）
        let entityExtractionResult = null;
        try {
          console.log(`Starting entity extraction for: ${file.originalname}`);
          // 非同期でエンティティ抽出を開始（プロミスを保存して後で結果を取得）
          const entityPromise = this.knowledgeGraphAgent.extractEntities(
            content.slice(0, 2000), // 処理時間短縮のため内容を制限
            file.originalname,
            basicResult.fileId
          ).catch(error => ({
            success: false,
            error: error.message,
            entities: [],
            keyTopics: [],
            totalEntities: 0
          }));

          // すぐに基本的な結果を返すため、エンティティ抽出は待たない
          entityExtractionResult = {
            success: true,
            message: 'エンティティ抽出を開始しました',
            entities: [],
            keyTopics: [],
            totalEntities: 0,
            processing: true
          };

          // バックグラウンドでエンティティ抽出を完了
          entityPromise.then(result => {
            console.log(`Entity extraction completed for: ${file.originalname}`, result);
          });

        } catch (entityError) {
          console.error('Entity extraction initialization failed:', entityError);
          entityExtractionResult = {
            success: false,
            error: entityError.message,
            entities: [],
            keyTopics: [],
            totalEntities: 0
          };
        }

        results.push({
          filename: file.originalname,
          success: true,
          fileId: basicResult.fileId,
          basicAnalysis: basicResult,
          aiAnalysis: {
            response: agentResult.output,
            toolsUsed: agentResult.intermediateSteps?.map(step => step.action?.tool) || [],
            processingSteps: agentResult.intermediateSteps?.length || 0
          },
          entityExtraction: entityExtractionResult
        });

      } catch (error) {
        console.error(`Error processing file ${file.originalname}:`, error);
        results.push({
          filename: file.originalname,
          success: false,
          error: error.message
        });
      }
    }

    return {
      success: true,
      processedCount: results.filter(r => r.success).length,
      totalCount: files.length,
      results
    };
  }

  async searchKnowledge(query, userId = 'default') {
    try {
      // 基本検索
      const basicResults = await this.documentProcessor.searchInDocuments(query);
      
      if (basicResults.length === 0) {
        return {
          success: true,
          query,
          results: [],
          message: '該当する文書が見つかりませんでした。'
        };
      }

      // AI による結果の分析と改善
      const agent = await this.initializeAgent();
      
      const searchContext = `検索クエリ: "${query}"

見つかった関連文書 (${basicResults.length}件):
${basicResults.slice(0, 5).map((doc, idx) => 
  `${idx + 1}. ${doc.originalName} (関連度: ${doc.relevanceScore})
  - 種類: ${doc.contentType}
  - キーワード: ${doc.keywords?.join(', ') || 'なし'}
  - 抜粋: ${doc.matchedSnippets?.[0] || doc.contentPreview}`
).join('\n\n')}

この検索結果を分析し、ユーザーに最も価値のある情報を提示してください。`;

      const analysisResult = await agent.invoke({ input: searchContext });

      return {
        success: true,
        query,
        resultsCount: basicResults.length,
        results: basicResults,
        aiAnalysis: analysisResult.output,
        toolsUsed: analysisResult.intermediateSteps?.map(step => step.action?.tool) || []
      };

    } catch (error) {
      console.error('Knowledge search error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  getUploadMiddleware() {
    return this.upload.array('documents', 5);
  }
}

module.exports = DataIngestAgent;