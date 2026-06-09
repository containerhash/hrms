const { jsPDF } = require("jspdf");

const PX = 0.2646;

const generatePreRequisitionPdf = async (req, res) => {
  try {
    const {
      requestedBy = "",
      date = "",
      positionRequired = "",
      numberOfVacancy = "",
      salaryRange = "",
      ageRange = "",
      mainDuties = "",
      requiredQualifications = "",
      requiredExperiences = "",
      otherSkills = "",
      deptHeadSignatureLabel = "Dept. Head Signature (Requested By)",
      recommendedByLabel = "Recommended by HRD",
      approvedByLabel = "Approved by C / MD",
      recommendedByName = "",
      approvedByName = "",
      recommendedByDate = "",
      approvedByDate = "",
    } = req.body;

    const cardWidthPx = 960;
    const cardWidth = cardWidthPx * PX;
    const pageWidth = cardWidth + 20 * PX;
    const pageHeight = 297;

    const doc = new jsPDF({
      orientation: "p",
      unit: "mm",
      format: [pageWidth, pageHeight]
    });

    const padX = 48 * PX;
    const padY = 40 * PX;
    const marginLeft = padX + 10 * PX;
    const contentWidth = cardWidth - padX * 2;
    const gutter = 48 * PX;
    const colWidth = (contentWidth - gutter) / 2;
    const colRight = marginLeft + colWidth + gutter;

    let y = padY;

    const drawUnderline = (x, yPos, w) => {
      doc.setDrawColor(191, 191, 191);
      doc.setLineWidth(0.3);
      doc.line(x, yPos, x + w, yPos);
    };

    const labelStyle = {
      fontSize: 11,
      fontWeight: 700,
      color: "rgba(26, 26, 26, 1)",
      letterSpacing: "0.5px",
      marginBottom: 4
    };

    const drawLabel = (text, x, yPos) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(labelStyle.fontSize);
      doc.setTextColor(26, 26, 26);
      const labelText = text.toUpperCase();
      doc.text(labelText, x, yPos);
    };

    const drawFieldValue = (value, x, yPos, w) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      if (value) {
        doc.text(value, x, yPos);
      }
      drawUnderline(x, yPos + 1.5, w);
    };

    doc.setFont("helvetica", "bold");
    doc.setFontSize(24 * 0.75);
    doc.setTextColor(22, 119, 255);
    doc.text("Virtuosway", marginLeft, y);
    y += 7;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13 * 0.75);
    doc.setTextColor(0, 0, 0);
    doc.text("Employee Pre-Requisition Form", marginLeft, y);
    y += 24 * PX;

    const instrPadX = 16 * PX;
    const instrPadY = 10 * PX;
    const instrFontSize = 11;
    doc.setFontSize(instrFontSize);
    const instrText = "INSTRUCTIONS: KINDLY ACCOMPLISH THE FORM COMPLETELY. CHECK THE ITEM THAT CORRESPONDS TO YOUR REQUEST.";
    const instrLines = doc.splitTextToSize(instrText, contentWidth - instrPadX * 2);
    const instrLineH = instrFontSize * 0.45;
    const instrBoxH = instrPadY * 2 + instrLines.length * instrLineH + 2;

    doc.setFillColor(245, 245, 245);
    doc.setDrawColor(232, 232, 232);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginLeft, y, contentWidth, instrBoxH, 1, 1, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(instrFontSize);
    doc.setTextColor(0, 0, 0);
    doc.text(instrLines, marginLeft + instrPadX, y + instrPadY + instrLineH * 0.7);
    y += instrBoxH + 24 * PX;

    const tagText = "TO BE FILLED BY REQUESTING DEPARTMENT HEAD";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    const tagTextWidth = doc.getTextWidth(tagText);
    const tagPadX = 14 * PX;
    const tagPadY = 4 * PX;
    const tagH = tagPadY * 2 + 11 * 0.35;
    const tagW = tagTextWidth + tagPadX * 2;

    doc.setFillColor(230, 244, 255);
    doc.setDrawColor(22, 119, 255);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginLeft, y, tagW, tagH, 1, 1, "FD");
    doc.setTextColor(22, 119, 255);
    doc.text(tagText, marginLeft + tagPadX, y + tagPadY + 11 * 0.3);
    y += tagH + 28 * PX;

    drawLabel("Requested By", marginLeft, y);
    drawLabel("Date", colRight, y);
    y += labelStyle.marginBottom * PX + 6;
    drawFieldValue(requestedBy, marginLeft, y, colWidth);
    drawFieldValue(date, colRight, y, colWidth);
    y += 24 * PX + 4;

    drawLabel("Position Required", marginLeft, y);
    drawLabel("Number of Vacancy", colRight, y);
    y += labelStyle.marginBottom * PX + 6;
    drawFieldValue(positionRequired, marginLeft, y, colWidth);
    drawFieldValue(numberOfVacancy, colRight, y, colWidth);
    y += 24 * PX + 4;

    drawLabel("Salary Range", marginLeft, y);
    drawLabel("Age Range", colRight, y);
    y += labelStyle.marginBottom * PX + 6;
    drawFieldValue(salaryRange, marginLeft, y, colWidth);
    drawFieldValue(ageRange, colRight, y, colWidth);
    y += 32 * PX + 4;

    drawLabel("Main Duties", marginLeft, y);
    y += labelStyle.marginBottom * PX + 4;
    const textAreaH = 88 * PX;
    doc.setDrawColor(217, 217, 217);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginLeft, y, contentWidth, textAreaH, 1, 1, "S");
    if (mainDuties) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      const lines = doc.splitTextToSize(mainDuties, contentWidth - 8);
      doc.text(lines, marginLeft + 4, y + 5);
    }
    y += textAreaH + 32 * PX;

    drawLabel("Required Qualifications", marginLeft, y);
    drawLabel("Required Experiences", colRight, y);
    y += labelStyle.marginBottom * PX + 4;
    doc.setDrawColor(217, 217, 217);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginLeft, y, colWidth, textAreaH, 1, 1, "S");
    doc.roundedRect(colRight, y, colWidth, textAreaH, 1, 1, "S");
    if (requiredQualifications) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      const qLines = doc.splitTextToSize(requiredQualifications, colWidth - 8);
      doc.text(qLines, marginLeft + 4, y + 5);
    }
    if (requiredExperiences) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      const eLines = doc.splitTextToSize(requiredExperiences, colWidth - 8);
      doc.text(eLines, colRight + 4, y + 5);
    }
    y += textAreaH + 24 * PX;

    drawLabel("Other Skills", marginLeft, y);
    y += labelStyle.marginBottom * PX + 4;
    drawFieldValue(otherSkills, marginLeft, y, contentWidth);
    y += 40 * PX + 4;

    const dhSigLineW = 300 * PX;
    const dhSigLineX = marginLeft + contentWidth - dhSigLineW;
    drawUnderline(dhSigLineX, y, dhSigLineW);
    y += 6 * PX + 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(
      deptHeadSignatureLabel.toUpperCase(),
      marginLeft + contentWidth,
      y,
      { align: "right" }
    );
    y += 8 * PX + 4;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(0, 0, 0);
    doc.text("APPROVAL WORKFLOW", marginLeft, y);
    y += 20 * PX + 5;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(recommendedByLabel.toUpperCase(), marginLeft, y);
    doc.text(approvedByLabel.toUpperCase(), colRight, y);
    y += 30 * PX + 4;

    const approvalSigW = Math.min(300 * PX, colWidth);
    drawUnderline(marginLeft, y, approvalSigW);
    drawUnderline(colRight, y, approvalSigW);
    y += 8 * PX + 6;

    const inlineLabelW = 70 * PX;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text("NAME:", marginLeft, y);
    doc.text("NAME:", colRight, y);
    drawFieldValue(
      recommendedByName,
      marginLeft + inlineLabelW,
      y,
      colWidth - inlineLabelW
    );
    drawFieldValue(
      approvedByName,
      colRight + inlineLabelW,
      y,
      colWidth - inlineLabelW
    );
    y += 16 * PX + 4;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("DATE:", marginLeft, y);
    doc.text("DATE:", colRight, y);
    drawFieldValue(
      recommendedByDate,
      marginLeft + inlineLabelW,
      y,
      colWidth - inlineLabelW
    );
    drawFieldValue(
      approvedByDate,
      colRight + inlineLabelW,
      y,
      colWidth - inlineLabelW
    );
    y += 16 * PX + 4;

    const sigLabelW = 90 * PX;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("SIGNATURE:", marginLeft, y);
    doc.text("SIGNATURE:", colRight, y);
    drawUnderline(marginLeft + sigLabelW, y + 2, colWidth - sigLabelW);
    drawUnderline(colRight + sigLabelW, y + 2, colWidth - sigLabelW);

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="Pre_Requisition_Form.pdf"',
      "Content-Length": pdfBuffer.length,
    });
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error("Error generating Pre-Requisition PDF:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to generate PDF",
      error: error.message,
    });
  }
};

module.exports = { generatePreRequisitionPdf };
