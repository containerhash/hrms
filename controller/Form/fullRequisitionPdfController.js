const { jsPDF } = require("jspdf");

const PX = 0.2646;

const generateFullRequisitionPdf = async (req, res) => {
  try {
    const {
      toName = "",
      toDesignation = "",
      toSignature = "",
      fromName = "",
      fromDesignation = "",
      fromSignature = "",
      department = "",
      designation = "",
      nos = "",
      location = "",
      salaryRange = "",
      qualification = "",
      language = "",
      computersSkills = "",
      otherSpecifications = "",
      jobDescription = "",
      jobPurpose = "",
      reportsTo = "",
      attached = "",
      allocation = "",
      isReplacement = false,
      replacementName = "",
      dateOfSeparation = "",
      replacementDesignation = "",
      replacementReason = "",
      replacementDepartment = "",
      tenure = "",
      replacementLocation = "",
      replacementSalary = "",
      justificationFilling = "",
      isNew = false,
      justification = "",
      expectedResults = "",
      hrName = "",
      hrDate = "",
      hrSignature = "",
      hrComments = "",
      mdName = "",
      mdDate = "",
      mdSignature = "",
      mdComments = "",
      candidateName = "",
      candidateTypeRolls = "",
      candidateFrom = "",
      candidateDesignation = "",
      packageOffered = "",
      conveyance = "",
      candidateDepartment = "",
      candidateAllocation = "",
      regularization = "",
      ceoLabel = "CEO",
      cmdLabel = "C / MD",
    } = req.body;

    const cardWidthPx = 960;
    const cardWidth = cardWidthPx * PX;
    const pageWidth = cardWidth + 20 * PX;
    const pageHeight = 450;

    const doc = new jsPDF({
      orientation: "p",
      unit: "mm",
      format: [pageWidth, pageHeight],
    });

    const padX = 32 * PX;
    const marginLeft = padX + 10 * PX;
    const contentWidth = cardWidth - padX * 2;
    const halfW = contentWidth / 2;
    const thirdW = contentWidth / 3;
    const rowH = 8;
    const bannerH = 7;

    let y = 28 * PX;

    const drawCell = (x, yPos, w, h) => {
      doc.setDrawColor(217, 217, 217);
      doc.setLineWidth(0.3);
      doc.rect(x, yPos, w, h);
    };

    const drawBlueBanner = (text, yPos, w) => {
      doc.setFillColor(59, 89, 152);
      doc.rect(marginLeft, yPos, w || contentWidth, bannerH, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.25);
      doc.setTextColor(255, 255, 255);
      doc.text(
        text.toUpperCase(),
        marginLeft + (w || contentWidth) / 2,
        yPos + 4.8,
        {
          align: "center",
        }
      );
    };

    const drawDarkBanner = (text, yPos, w) => {
      doc.setFillColor(27, 42, 74);
      doc.rect(marginLeft, yPos, w || contentWidth, bannerH, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.25);
      doc.setTextColor(255, 255, 255);
      doc.text(
        text.toUpperCase(),
        marginLeft + (w || contentWidth) / 2,
        yPos + 4.8,
        {
          align: "center",
        }
      );
    };

    const lbl = (text, x, yPos) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(26, 26, 26);
      doc.text(text.toUpperCase(), x, yPos);
    };

    const val = (text, x, yPos, w) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      if (text) doc.text(text, x, yPos);
      doc.setDrawColor(191, 191, 191);
      doc.setLineWidth(0.25);
      doc.line(x, yPos + 1.5, x + w, yPos + 1.5);
    };

    const inlineField = (label, value, x, yPos, labelW, fieldW) => {
      lbl(label, x + 2, yPos + 4.5);
      val(value, x + labelW, yPos + 4.5, fieldW - labelW - 2);
    };

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(22, 119, 255);
    doc.text("Virtuosway", pageWidth / 2, y, { align: "center" });
    y += 7;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.text("HR REQUISITION FORM", pageWidth / 2, y, { align: "center" });
    y += 8;

    doc.setFillColor(59, 89, 152);
    doc.rect(marginLeft, y, halfW, bannerH, "F");
    doc.rect(marginLeft + halfW, y, halfW, bannerH, "F");
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.line(marginLeft + halfW, y, marginLeft + halfW, y + bannerH);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.25);
    doc.setTextColor(255, 255, 255);
    doc.text("TO:", marginLeft + halfW / 2, y + 4.8, { align: "center" });
    doc.text("FROM:", marginLeft + halfW + halfW / 2, y + 4.8, {
      align: "center",
    });
    y += bannerH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Name:", toName, marginLeft, y, 18, halfW);
    inlineField("Name:", fromName, marginLeft + halfW, y, 18, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Designation:", toDesignation, marginLeft, y, 28, halfW);
    inlineField(
      "Designation:",
      fromDesignation,
      marginLeft + halfW,
      y,
      28,
      halfW
    );
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Signature:", toSignature, marginLeft, y, 24, halfW);
    inlineField("Signature:", fromSignature, marginLeft + halfW, y, 24, halfW);
    y += rowH + 5;

    drawBlueBanner("Requirement and Specification", y);
    y += bannerH;

    const specRowH = 8;
    const specDoubleH = specRowH * 2;

    drawCell(marginLeft, y, halfW, specRowH);
    drawCell(marginLeft + halfW, y, halfW, specDoubleH);
    inlineField("Department:", department, marginLeft, y, 28, halfW);
    lbl("Computers / Skills:", marginLeft + halfW + 2, y + 4.5);
    if (computersSkills) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      const csLines = doc.splitTextToSize(computersSkills, halfW - 8);
      doc.text(csLines, marginLeft + halfW + 2, y + 9);
    }
    y += specRowH;

    drawCell(marginLeft, y, halfW, specRowH);
    inlineField("Designation:", designation, marginLeft, y, 28, halfW);
    y += specRowH;

    drawCell(marginLeft, y, halfW, specRowH);
    drawCell(marginLeft + halfW, y, halfW, specDoubleH);
    inlineField("Nos.:", nos, marginLeft, y, 28, halfW);
    lbl("Any Other Specifications:", marginLeft + halfW + 2, y + 4.5);
    if (otherSpecifications) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      const osLines = doc.splitTextToSize(otherSpecifications, halfW - 8);
      doc.text(osLines, marginLeft + halfW + 2, y + 9);
    }
    y += specRowH;

    drawCell(marginLeft, y, halfW, specRowH);
    inlineField("Location:", location, marginLeft, y, 28, halfW);
    y += specRowH;

    const tripleH = specRowH * 3;
    drawCell(marginLeft, y, halfW, specRowH);
    drawCell(marginLeft + halfW, y, halfW, tripleH);
    inlineField("Salary Range:", salaryRange, marginLeft, y, 30, halfW);
    lbl("Job Description:", marginLeft + halfW + 2, y + 4.5);
    if (jobDescription) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      const jdLines = doc.splitTextToSize(jobDescription, halfW - 8);
      doc.text(jdLines, marginLeft + halfW + 2, y + 9);
    }
    y += specRowH;

    drawCell(marginLeft, y, halfW, specRowH);
    inlineField("Qualification:", qualification, marginLeft, y, 30, halfW);
    y += specRowH;

    drawCell(marginLeft, y, halfW, specRowH);
    inlineField("Language:", language, marginLeft, y, 28, halfW);
    y += specRowH + 5;

    drawBlueBanner("Proposed Terms of Reference", y);
    y += bannerH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Job Purpose:", jobPurpose, marginLeft, y, 28, halfW);
    inlineField("Reports To:", reportsTo, marginLeft + halfW, y, 24, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Attached:", attached, marginLeft, y, 28, halfW);
    inlineField("Allocation:", allocation, marginLeft + halfW, y, 24, halfW);
    y += rowH + 5;

    drawBlueBanner("Nature of Vacancy", y);
    y += bannerH;

    drawCell(marginLeft, y, contentWidth, rowH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(26, 26, 26);
    doc.rect(marginLeft + 3, y + 2.5, 3.5, 3.5);
    if (isReplacement) {
      doc.setFillColor(26, 26, 26);
      doc.rect(marginLeft + 3.5, y + 2.7, 2.5, 2.5, "F");
    }
    doc.text("REPLACEMENT", marginLeft + 8, y + 5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(102, 102, 102);
    doc.text(
      "If replacement, please specify who you are replacing and reason",
      marginLeft + 33,
      y + 5
    );
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Name:", replacementName, marginLeft, y, 18, halfW);
    inlineField(
      "Date of Separation:",
      dateOfSeparation,
      marginLeft + halfW,
      y,
      38,
      halfW
    );
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField(
      "Designation:",
      replacementDesignation,
      marginLeft,
      y,
      28,
      halfW
    );
    inlineField("Reason:", replacementReason, marginLeft + halfW, y, 18, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Department:", replacementDepartment, marginLeft, y, 28, halfW);
    inlineField("Tenure (Yrs):", tenure, marginLeft + halfW, y, 30, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Location:", replacementLocation, marginLeft, y, 28, halfW);
    inlineField("Salary:", replacementSalary, marginLeft + halfW, y, 18, halfW);
    y += rowH;

    const justificationCellH = 18;
    drawCell(marginLeft, y, contentWidth, justificationCellH);
    lbl("Justification for filling up the position:", marginLeft + 2, y + 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    if (justificationFilling) {
      const jfLines = doc.splitTextToSize(
        justificationFilling,
        contentWidth - 8
      );
      doc.text(jfLines, marginLeft + 2, y + 9);
    }
    doc.setDrawColor(191, 191, 191);
    doc.setLineWidth(0.25);
    doc.line(marginLeft + 2, y + 14, marginLeft + contentWidth - 2, y + 14);
    y += justificationCellH + 1;

    drawCell(marginLeft, y, contentWidth, rowH);
    doc.setDrawColor(217, 217, 217);
    doc.setLineWidth(0.3);
    doc.rect(marginLeft + 3, y + 2.5, 3.5, 3.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(26, 26, 26);
    if (isNew) {
      doc.setFillColor(26, 26, 26);
      doc.rect(marginLeft + 3.5, y + 2.7, 2.5, 2.5, "F");
    }
    doc.text("NEW", marginLeft + 8, y + 5);
    y += rowH;

    const textBoxH = 18;
    drawCell(marginLeft, y, halfW, textBoxH);
    drawCell(marginLeft + halfW, y, halfW, textBoxH);
    lbl("Justification:", marginLeft + 2, y + 4);
    lbl("Expected Results:", marginLeft + halfW + 2, y + 4);
    if (justification) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      const jLines = doc.splitTextToSize(justification, halfW - 8);
      doc.text(jLines, marginLeft + 2, y + 8);
    }
    if (expectedResults) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      const eLines = doc.splitTextToSize(expectedResults, halfW - 8);
      doc.text(eLines, marginLeft + halfW + 2, y + 8);
    }
    y += textBoxH + 5;

    doc.setFillColor(59, 89, 152);
    doc.rect(marginLeft, y, halfW, bannerH, "F");
    doc.rect(marginLeft + halfW, y, halfW, bannerH, "F");
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.line(marginLeft + halfW, y, marginLeft + halfW, y + bannerH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.25);
    doc.setTextColor(255, 255, 255);
    doc.text("RECOMMENDATION BY HR", marginLeft + halfW / 2, y + 4.8, {
      align: "center",
    });
    doc.text(
      "APPROVAL BY MD (IF NEW)",
      marginLeft + halfW + halfW / 2,
      y + 4.8,
      { align: "center" }
    );
    y += bannerH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Name:", hrName, marginLeft, y, 18, halfW);
    inlineField("Name:", mdName, marginLeft + halfW, y, 18, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Date:", hrDate, marginLeft, y, 18, halfW);
    inlineField("Date:", mdDate, marginLeft + halfW, y, 18, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Signature:", hrSignature, marginLeft, y, 24, halfW);
    inlineField("Signature:", mdSignature, marginLeft + halfW, y, 24, halfW);
    y += rowH;

    drawCell(marginLeft, y, halfW, rowH);
    drawCell(marginLeft + halfW, y, halfW, rowH);
    inlineField("Comments:", hrComments, marginLeft, y, 24, halfW);
    inlineField("Comments:", mdComments, marginLeft + halfW, y, 24, halfW);
    y += rowH + 5;

    drawBlueBanner("Closure - By HRD", y);
    y += bannerH;

    drawCell(marginLeft, y, contentWidth, 7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(26, 26, 26);
    doc.text("CANDIDATE IDENTIFIED", marginLeft + contentWidth / 2, y + 5, {
      align: "center",
    });
    y += 7;

    drawCell(marginLeft, y, thirdW, rowH);
    drawCell(marginLeft + thirdW, y, thirdW, rowH);
    drawCell(marginLeft + thirdW * 2, y, thirdW, rowH);
    inlineField("Name:", candidateName, marginLeft, y, 16, thirdW);
    inlineField(
      "Type/Rolls:",
      candidateTypeRolls,
      marginLeft + thirdW,
      y,
      26,
      thirdW
    );
    inlineField("From:", candidateFrom, marginLeft + thirdW * 2, y, 16, thirdW);
    y += rowH;

    drawCell(marginLeft, y, thirdW, rowH);
    drawCell(marginLeft + thirdW, y, thirdW, rowH);
    drawCell(marginLeft + thirdW * 2, y, thirdW, rowH);
    inlineField(
      "Designation:",
      candidateDesignation,
      marginLeft,
      y,
      28,
      thirdW
    );
    inlineField(
      "Package Offered NRS:",
      packageOffered,
      marginLeft + thirdW,
      y,
      42,
      thirdW
    );
    inlineField(
      "Conveyance:",
      conveyance,
      marginLeft + thirdW * 2,
      y,
      28,
      thirdW
    );
    y += rowH;

    const candidateRowH = 14;
    drawCell(marginLeft, y, thirdW, candidateRowH);
    drawCell(marginLeft + thirdW, y, thirdW, candidateRowH);
    drawCell(marginLeft + thirdW * 2, y, thirdW, candidateRowH);
    inlineField("Department:", candidateDepartment, marginLeft, y, 28, thirdW);
    inlineField(
      "Allocation:",
      candidateAllocation,
      marginLeft + thirdW,
      y,
      24,
      thirdW
    );
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(26, 26, 26);
    doc.text(
      "Regularization with T&C Changes:",
      marginLeft + thirdW * 2 + 2,
      y + 4
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    if (regularization) {
      doc.text(regularization, marginLeft + thirdW * 2 + 2, y + 9);
    }
    doc.setDrawColor(191, 191, 191);
    doc.setLineWidth(0.25);
    doc.line(
      marginLeft + thirdW * 2 + 2,
      y + 10,
      marginLeft + thirdW * 2 + thirdW - 2,
      y + 10
    );
    y += candidateRowH + 5;

    drawBlueBanner("Approving Authority", y);
    y += bannerH + 20;

    const sigAreaW = halfW - 20;
    const ceoCenterX = marginLeft + halfW / 2;
    const mdCenterX = marginLeft + halfW + halfW / 2;

    doc.setDrawColor(26, 26, 26);
    doc.setLineWidth(0.3);
    doc.line(ceoCenterX - sigAreaW / 2, y, ceoCenterX + sigAreaW / 2, y);
    y += 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(26, 26, 26);
    doc.text(ceoLabel.toUpperCase(), ceoCenterX, y, { align: "center" });

    const mdY = y - 6;
    doc.line(mdCenterX - sigAreaW / 2, mdY, mdCenterX + sigAreaW / 2, mdY);
    doc.text(cmdLabel.toUpperCase(), mdCenterX, y, { align: "center" });
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.75);
    doc.setTextColor(153, 153, 153);
    doc.text(
      "VIRTUOSWAY CORPORATE HR PROPRIETARY DOCUMENT - CONFIDENTIAL",
      pageWidth / 2,
      y,
      { align: "center" }
    );

    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="HR_Requisition_Form.pdf"',
      "Content-Length": pdfBuffer.length,
    });
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error("Error generating Full Requisition PDF:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to generate PDF",
      error: error.message,
    });
  }
};

module.exports = { generateFullRequisitionPdf };
