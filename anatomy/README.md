# 解剖切面與施打深度（個人學習用）

- **真人切片**：量體表到組織的深度。水平面每 5 mm 一張（0.33 mm/px）；冠狀、矢狀面由每 1 mm 的切片重組，每 5 mm 一張（0.66 mm/px）。
- **3D 模型**：認結構與相對位置。皮膚位置不準，不用於決定深度；沒有周邊神經、脊髓、肺、多裂肌、腰方肌。
- **組織標籤**（`data/lab/`，2 mm 網格）：點選時的名稱、範圍與深度來源。位置由人工在切片上標點，電腦再沿筋膜描邊，屬推估；認不出來的標為「未能辨認」。前臂只分屈、伸肌群；手部與頸部左側肌肉未細分。
- **神經走向**（`data/nerves.json`，`tools/nerves/`）：BodyParts3D 沒有周邊神經。這裡依教科書走向，以伴行血管、骨性標記與肌肉間隙為路標自行描出（右側與左側各 29 條，另有脊髓與馬尾），粗細放大。是示意，不是掃描資料，不能用來判斷施打時能否避開神經。
- **剖面固定不透明**：透明滑桿只影響立體部分；被切掉那側的選取構造以淡影顯示，用 stencil 避免疊到剖面，只有選取的神經會以細線透出。
- **神經學習**：與切面查詢分開的模式，只留一條神經（從神經根到末端）與它支配的肌肉；肌肉對應來自 `nerves.js` 的支配表。
- **載入**：先讀清單，照片就能用；3D 在背景下載與建立。模型由 `tools/pack.py` 壓縮（21.7 → 4.8 MB，誤差 0.03 mm），`core.js` 的 `unpack` 還原，`tools/unpack.py` 是 Python 版。未壓縮的 `body.bin` 在 git 歷史 `aec2a1a`，或由 `tools/build.py` 重建。
- `vendor/three.min.js` 是用 esbuild 把 three.js 用到的類別與 OrbitControls 打包縮小（`--bundle --minify --format=esm`）；要用新的類別時，先把它加進匯出清單重新打包。
- **逐層透明**：3D 右側滑桿由淺到深讓構造變透明。順序依 manifest 的 `d`（離模型皮膚的距離，`tools/layers.py` 產生），只排先後，不能當深度。選取構造時自動調到看得見，整條高亮，環線是切面位置。
- **清晰 MRI**（`data/hd/`，`tools/hd/`）：另外兩位真人的高解析掃描。髖到足：zenodo 17591604（CC BY 4.0，T1，0.71×0.71×1 mm）；腰椎：SPIDER，zenodo 10159290（CC BY 4.0，T2 SPACE，0.47×0.47×0.9 mm）。切面位置用骨骼標記內插，只是概略對應；已去背景，點一下量到同一切面上最近體表的距離。髖、膝、小腿影像上的橫線是分段掃描的接縫。
- **MRI 對照**（`data/mri/`）：同一具大體冷凍前的 T1、T2（冠狀掃描，1.875 mm、層距 4 mm），變形對位到切片。外形對得較準，內部構造可能差幾 mm 到 1 cm 左右；肘、腕手沒有完整掃到。
- **超音波對照**（`compare.js`）：由照片與組織範圍算出的模擬圖，不是實際掃描。`data/us/` 是三張真人範例。
- **神經支配**（`nerves.js`）：依常見教科書整理，各書的神經根範圍可能差一節。

僅供學習。實際治療深度須以超音波在病人身上量測。

    python3 -m http.server 8000     # 在本資料夾執行，開 http://localhost:8000
    node --test core.test.mjs       # 計算核心測試

重建資料：`tools/build.py`（需 numpy、fast-simplification）、`tools/fetch.py` 後接 `tools/slices.py`（需 pillow、numpy；輸出逐張 WebP 的切片包 `.bin`）。MRI：`tools/labels/` 的 mri1 → mri2 → mri3。組織標籤：`tools/labels/` 依序執行 fix → prep → reg → snap → ws → export（需 numpy、scipy、SimpleITK、scikit-image、numba，以及 Visible Human 冷凍 CT；腳本路徑依當時工作目錄，重跑前需調整）。官方原始檔第 2424–2435 張（小腿）全黑，畫面上標示為缺資料。

資料來源
- BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International（經篩選、簡化、加上中文名稱）
- U.S. National Library of Medicine, Visible Human Project（切片照片經裁切、翻轉、壓縮；冷凍 CT 用於對位與標籤）
- 真人超音波：DeepACSA training images, Paul Ritsche, CC BY 4.0, https://doi.org/10.5281/zenodo.5799204（裁切並加上範圍線）
- three.js（MIT，見 `vendor/LICENSE`）
