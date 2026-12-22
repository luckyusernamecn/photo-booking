# 解剖切面與施打深度（個人學習用）

- **真人切片**：量體表到組織的深度。每 10 mm 一張水平切面，0.33 mm/px。
- **3D 模型**：認結構與相對位置。皮膚位置不準，不用於決定深度；沒有周邊神經、脊髓、肺、多裂肌、腰方肌。

僅供學習。實際治療深度須以超音波在病人身上量測。

    python3 -m http.server 8000     # 在本資料夾執行，開 http://localhost:8000
    node --test core.test.mjs       # 計算核心測試

重建資料：`tools/build.py`（需 numpy、fast-simplification）、`tools/slices.py`（需 pillow）。

資料來源
- BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International（經篩選、簡化、加上中文名稱）
- U.S. National Library of Medicine, Visible Human Project（經裁切、翻轉、壓縮）
- three.js（MIT，見 `vendor/LICENSE`）
