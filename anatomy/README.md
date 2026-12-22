# 解剖切面與施打深度（個人學習用）

- **真人切片**：量體表到組織的深度。水平面每 5 mm 一張（0.33 mm/px）；冠狀、矢狀面由每 1 mm 的切片重組，每 5 mm 一張（0.66 mm/px）。
- **3D 模型**：認結構與相對位置。皮膚位置不準，不用於決定深度；沒有周邊神經、脊髓、肺、多裂肌、腰方肌。
- **組織標籤**（`data/lab/`，2 mm 網格）：點選時的名稱、範圍與深度來源。位置由人工在切片上標點，電腦再沿筋膜描邊，屬推估；認不出來的標為「未能辨認」。前臂只分屈、伸肌群；手部與頸部左側肌肉未細分。
- **神經支配**（`nerves.js`）：依常見教科書整理，各書的神經根範圍可能差一節。

僅供學習。實際治療深度須以超音波在病人身上量測。

    python3 -m http.server 8000     # 在本資料夾執行，開 http://localhost:8000
    node --test core.test.mjs       # 計算核心測試

重建資料：`tools/build.py`（需 numpy、fast-simplification）、`tools/fetch.py` 後接 `tools/slices.py`（需 pillow、numpy）。組織標籤：`tools/labels/` 依序執行 fix → prep → reg → snap → ws → export（需 numpy、scipy、SimpleITK、scikit-image、numba，以及 Visible Human 冷凍 CT；腳本路徑依當時工作目錄，重跑前需調整）。官方原始檔第 2424–2435 張（小腿）全黑，畫面上標示為缺資料。

資料來源
- BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International（經篩選、簡化、加上中文名稱）
- U.S. National Library of Medicine, Visible Human Project（切片照片經裁切、翻轉、壓縮；冷凍 CT 用於對位與標籤）
- three.js（MIT，見 `vendor/LICENSE`）
